'use strict';

const { app, BrowserWindow, ipcMain, shell, nativeTheme, clipboard, nativeImage, dialog, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { describeError, validPath, expandPath, completeDirectories, listChildren, inspectFolder, getPlaces, getDrives, statEntry, trashItem, moveItem, moveItems, copyItems, renameItem, createFolder, previewFile, searchFileContents, searchFolder, analyzeStorage } = require('./file-service');
const { registerFavoritesHandlers } = require('./favorites-service');
const { summarizeFile } = require('./ask-sorlo-models');
const { registerAskSorlo } = require('./ask-sorlo-ipc');
const { registerFolderTasks } = require('./tasks/ipc');

const scans = new Map();
const watchers = new Map();
const MAX_ITEMS = 100000;
const CHUNK_SIZE = 160;
const MAX_CONCURRENT_STATS = 16;

function validRequestId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

function sendScan(sender, id, event) {
  try { sender.send('fm:scan-event', { id, ...event }); } catch { /* The originating pane may have closed. */ }
}

async function runScan(sender, id, input, owner) {
  const state = { canceled: false, sender, owner };
  scans.set(id, state);
  const location = expandPath(input);
  let dir;
  try {
    const target = await fs.promises.stat(location);
    if (!target.isDirectory()) throw Object.assign(new Error(), { code: 'ENOTDIR' });
    if (state.canceled) return;
    dir = await fs.promises.opendir(location);
    sendScan(sender, id, { type: 'start', path: location });
    let names = [];
    let total = 0;
    for await (const dirent of dir) {
      if (state.canceled) break;
      names.push(dirent.name);
      total++;
      if (names.length >= CHUNK_SIZE) {
        await sendChunk(sender, id, location, names, state);
        names = [];
      }
      if (total >= MAX_ITEMS) break;
    }
    if (names.length && !state.canceled) await sendChunk(sender, id, location, names, state);
    if (!state.canceled) sendScan(sender, id, { type: 'end', path: location, total, truncated: total >= MAX_ITEMS });
  } catch (error) {
    if (!state.canceled) sendScan(sender, id, { type: 'error', path: location, error: describeError(error) });
  } finally {
    scans.delete(id);
    // Async iterator closes dir on completion; explicit close is only needed if
    // opening succeeded but iteration did not begin.
  }
}

async function sendChunk(sender, id, location, names, state) {
  const entries = new Array(names.length);
  let next = 0;
  async function worker() {
    while (!state.canceled) {
      const index = next++;
      if (index >= names.length) return;
      entries[index] = await statEntry(location, names[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_STATS, names.length) }, worker));
  if (!state.canceled) sendScan(sender, id, { type: 'chunk', entries });
}

function stopWatch(id) {
  const record = watchers.get(id);
  if (record) {
    clearTimeout(record.timer);
    record.watcher.close();
  }
  watchers.delete(id);
}

function createWindow(initialPath = '') {
  const icon = path.join(__dirname, 'assets', process.platform === 'win32' ? 'sorlo-app-icon.ico' : 'sorlo-app-icon.png');
  const win = new BrowserWindow({
    title: 'Sorlo — File explorer',
    icon,
    width: 1600,
    height: 900,
    minWidth: 740,
    minHeight: 480,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#171b20' : '#f3f4f2',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: true,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'), initialPath ? { query: { path: initialPath } } : undefined);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  // BrowserWindow.webContents cannot be accessed after the native window closes.
  const contents = win.webContents;
  win.on('closed', () => {
    for (const state of scans.values()) if (state.owner === contents) state.canceled = true;
    for (const [id, record] of watchers) if (record.sender === contents) stopWatch(id);
  });
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock.setIcon(path.join(__dirname, 'assets', 'sorlo-app-icon.png'));
  registerFavoritesHandlers(ipcMain, path.join(app.getPath('userData'), 'favorites.json'));
  registerAskSorlo(ipcMain, { storagePath: path.join(app.getPath('userData'), 'ask-sorlo-credentials.json'), safeStorage, openExternal: url => shell.openExternal(url), trashItem: location => shell.trashItem(location) });
  registerFolderTasks(ipcMain, { storagePath: path.join(app.getPath('userData'), 'folder-tasks.json'), dialog, BrowserWindow });
  ipcMain.handle('fm:choose-setup-folder', async (event, purpose) => {
    if (event.senderFrame !== event.sender.mainFrame) return null;
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner) return null;
    const result = await dialog.showOpenDialog(owner, {
      title: purpose === 'startup' ? 'Choose startup folder' : 'Choose a folder for Ask Sorlo',
      properties: ['openDirectory']
    });
    return result.canceled ? null : result.filePaths[0] || null;
  });
  ipcMain.handle('fm:choose-background', async event => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return null;
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner) return null;
    const result = await dialog.showOpenDialog(owner, {
      title: 'Choose background image',
      properties: ['openFile'],
      filters: [{ name: 'Background images', extensions: ['png', 'jpg', 'jpeg'] }]
    });
    const location = result.filePaths[0];
    if (result.canceled || !location) return null;
    try {
      if (!['.png', '.jpg', '.jpeg'].includes(path.extname(location).toLowerCase())) throw new Error('Choose a PNG or JPEG image.');
      const preview = await previewFile(location);
      if (preview.type !== 'image' || !preview.width || !preview.height) throw new Error(preview.reason || 'This image could not be read.');
      const image = nativeImage.createFromDataURL(preview.dataUrl);
      if (image.isEmpty()) throw new Error('This image could not be read.');
      const { width, height } = image.getSize();
      const scale = Math.min(1, 1200 / Math.max(width, height));
      const resized = image.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
      const jpeg = resized.toJPEG(78);
      if (!jpeg.length || jpeg.length > 1024 * 1024) throw new Error('Choose a smaller image.');
      return 'data:image/jpeg;base64,' + jpeg.toString('base64');
    } catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:places', async () => ({
    ...await getPlaces(), startupFolder: process.env.SORLO_STARTUP_FOLDER || ''
  }));
  ipcMain.handle('fm:can-open-folder', async (_event, location) => {
    if (!validPath(location) || !path.isAbsolute(location)) return false;
    try {
      const directory = await fs.promises.opendir(location);
      await directory.close();
      return true;
    } catch { return false; }
  });
  ipcMain.handle('fm:drives', getDrives);
  ipcMain.handle('fm:complete-directories', async (_event, value) => {
    if (!validPath(value)) return [];
    try { return await completeDirectories(value); }
    catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return []; throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:list-children', async (_event, value, query) => {
    if (!validPath(value) || typeof query !== 'string') return [];
    try { return await listChildren(value, query); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:inspect-folder', async (_event, location) => {
    try { return await inspectFolder(location); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:preview', async (_event, value) => {
    try {
      const preview = await previewFile(value);
      if (validPath(value) && ['pdf', 'document', 'presentation'].includes(preview.type)) {
        try {
          const thumbnail = await nativeImage.createThumbnailFromPath(expandPath(value), { width: 900, height: 1100 });
          if (!thumbnail.isEmpty()) return { ...preview, thumbnailDataUrl: thumbnail.toDataURL() };
        } catch { /* Text or metadata preview remains available without a platform thumbnail. */ }
      }
      return preview;
    }
    catch (error) { throw new Error(describeError(error)); }
  });
  const summaries = new WeakMap();
  ipcMain.handle('fm:local-summary', async (event, location, preferences) => {
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame) return null;
    summaries.get(frame)?.abort();
    if (location === null) return null;
    const controller = new AbortController();
    summaries.set(frame, controller);
    const sender = event.sender;
    const abort = () => controller.abort();
    sender.once('destroyed', abort);
    try {
      return await summarizeFile(location, AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]), process.env, undefined, preferences);
    } catch {
      return controller.signal.aborted ? null : { reason: 'Local summary generation timed out.' };
    } finally {
      sender.removeListener('destroyed', abort);
      if (summaries.get(frame) === controller) summaries.delete(frame);
    }
  });
  ipcMain.handle('fm:search-contents', async (_event, values, query) => {
    try { return await searchFileContents(values, query); }
    catch (error) { throw new Error(describeError(error)); }
  });
  const folderSearches = new WeakMap();
  ipcMain.handle('fm:search-folder', async (event, value, query, includeContents) => {
    const frame = event.senderFrame;
    if (!frame) return null;
    const request = {};
    folderSearches.set(frame, request);
    if (!query) return null;
    try {
      return await searchFolder(value, query, includeContents === true,
        () => frame.detached || folderSearches.get(frame) !== request);
    } catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:analyze-storage', async (_event, value) => {
    try { return await analyzeStorage(value); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:system-icon', async (_event, value, requestedSize) => {
    if (!validPath(value)) return null;
    const location = expandPath(value);
    const size = ['small', 'normal', 'large'].includes(requestedSize) ? requestedSize : 'small';
    try {
      const stat = await fs.promises.lstat(location);
      if (!stat.isFile()) return null;
      return (await app.getFileIcon(location, { size })).toDataURL();
    } catch { return null; }
  });
  ipcMain.handle('fm:image-thumbnail', async (_event, value, requestedSize) => {
    if (!validPath(value)) return null;
    const location = expandPath(value);
    const size = Math.max(24, Math.min(256, Number(requestedSize) || 64));
    try {
      const stat = await fs.promises.stat(location);
      const extension = path.extname(location).toLocaleLowerCase();
      if (!stat.isFile() || stat.size > 30 * 1024 * 1024 || !['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico'].includes(extension)) return null;
      return (await nativeImage.createThumbnailFromPath(location, { width: size, height: size })).toDataURL();
    } catch { return null; }
  });
  ipcMain.handle('fm:video-thumbnail', async (_event, value, requestedSize) => {
    if (!validPath(value)) return null;
    const location = expandPath(value);
    const size = Math.max(48, Math.min(256, Number(requestedSize) || 96));
    try {
      const stat = await fs.promises.stat(location);
      const extension = path.extname(location).toLocaleLowerCase();
      if (!stat.isFile() || stat.size > 500 * 1024 * 1024 || !['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.wmv'].includes(extension)) return null;
      return (await nativeImage.createThumbnailFromPath(location, { width: size, height: size })).toDataURL();
    } catch { return null; }
  });
  ipcMain.handle('fm:move', async (_event, source, destinationDirectory) => {
    try { return await moveItem(source, destinationDirectory); }
    catch (error) {
      const wrapped = new Error(describeError(error));
      wrapped.code = error.code;
      throw wrapped;
    }
  });
  ipcMain.handle('fm:move-many', async (_event, sources, destinationDirectory) => {
    try { return await moveItems(sources, destinationDirectory); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:copy-many', async (_event, sources, destinationDirectory) => {
    try { return await copyItems(sources, destinationDirectory); }
    catch (error) { throw new Error(describeError(error)); }
  });
  const pendingTrash = new Set();
  ipcMain.handle('fm:trash', async (event, value) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || !validPath(value) || !path.isAbsolute(value)) throw new Error('Invalid path for Trash.');
    const location = path.resolve(value);
    if (pendingTrash.has(owner.id)) return 'canceled';
    const ownerId = owner.id;
    pendingTrash.add(ownerId);
    try {
      const destination = process.platform === 'win32' ? 'Recycle Bin' : 'Trash';
      return await trashItem(location, async (target, isDirectory) => {
        const action = `Move to ${destination}`;
        const { response } = await dialog.showMessageBox(owner, {
          type: 'warning', title: action,
          message: `Move “${path.basename(target)}” to ${destination}?`,
          detail: isDirectory ? `This includes everything inside the folder.\n\n${target}` : target,
          buttons: ['Cancel', action], defaultId: 0, cancelId: 0, noLink: true
        });
        return response === 1 && !owner.isDestroyed() && Boolean(event.senderFrame);
      }, target => shell.trashItem(target));
    } catch (error) { throw new Error(describeError(error)); }
    finally { pendingTrash.delete(ownerId); }
  });
  ipcMain.handle('fm:rename', async (_event, source, nextName) => {
    try { return await renameItem(source, nextName); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:create-folder', async (_event, parent, name) => {
    try { return await createFolder(parent, name); }
    catch (error) { throw new Error(describeError(error)); }
  });
  ipcMain.handle('fm:open', async (_event, value) => {
    if (!validPath(value)) throw new Error('Invalid path.');
    const location = expandPath(value);
    const stat = await fs.promises.stat(location);
    if (stat.isDirectory()) return { directory: true, path: location };
    const error = await shell.openPath(location);
    if (error) throw new Error(error);
    return { directory: false, path: location };
  });
  ipcMain.handle('fm:open-with', async (_event, value) => {
    if (!validPath(value)) throw new Error('Invalid path.');
    const location = expandPath(value);
    const stat = await fs.promises.stat(location);
    if (stat.isDirectory()) throw new Error('Open With is available for files.');
    if (process.platform === 'win32') {
      await new Promise((resolve, reject) => {
        const { execFile } = require('node:child_process');
        execFile('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', location], { windowsHide: true }, error => error ? reject(error) : resolve());
      });
      return location;
    }
    throw new Error('The native Open With chooser is not available in this prototype on this platform.');
  });
  ipcMain.handle('fm:open-window', async (_event, value) => {
    if (!validPath(value)) throw new Error('Invalid path.');
    const location = expandPath(value);
    if (!(await fs.promises.stat(location)).isDirectory()) throw new Error('Open in New Window is available for folders.');
    createWindow(location);
    return location;
  });
  ipcMain.handle('fm:copy-path', (_event, value) => {
    if (!validPath(value)) throw new Error('Invalid path.');
    const location = expandPath(value);
    clipboard.writeText(location);
    return location;
  });
  ipcMain.handle('fm:reveal', async (_event, value) => {
    if (!validPath(value)) throw new Error('Invalid path.');
    const location = expandPath(value);
    await fs.promises.stat(location);
    shell.showItemInFolder(location);
    return location;
  });
  ipcMain.on('fm:scan', (event, { id, path: value } = {}) => {
    if (!validRequestId(id) || !validPath(value) || scans.has(id)) return;
    void runScan(event.senderFrame, id, value, event.sender);
  });
  ipcMain.on('fm:scan-cancel', (event, id) => {
    if (validRequestId(id) && scans.get(id)?.sender === event.senderFrame) scans.get(id).canceled = true;
  });
  ipcMain.on('fm:watch', (event, { id, path: value } = {}) => {
    if (!validRequestId(id) || !validPath(value)) return;
    if (watchers.has(id)) return;
    try {
      const watcher = fs.watch(expandPath(value), () => {
        const record = watchers.get(id);
        if (!record) return;
        clearTimeout(record.timer);
        record.timer = setTimeout(() => {
          try { event.senderFrame.send('fm:watch-event', { id, type: 'invalidate' }); } catch { stopWatch(id); }
        }, 250);
      });
      watcher.on('error', error => {
        try { event.senderFrame.send('fm:watch-event', { id, type: 'error', error: describeError(error) }); } catch { /* Pane closed. */ }
        stopWatch(id);
      });
      watchers.set(id, { watcher, timer: null, sender: event.sender, frame: event.senderFrame });
    } catch (error) {
      event.senderFrame.send('fm:watch-event', { id, type: 'error', error: describeError(error) });
    }
  });
  ipcMain.on('fm:watch-stop', (event, id) => { if (validRequestId(id) && watchers.get(id)?.frame === event.senderFrame) stopWatch(id); });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { for (const id of [...watchers.keys()]) stopWatch(id); });
