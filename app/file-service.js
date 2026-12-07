'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { isTextFile, previewRegularFile } = require('./preview-service');
const execFileAsync = promisify(execFile);

function describeError(error) {
  if (error && error.code === 'EACCES') return 'Access denied.';
  if (error && error.code === 'EPERM') return 'Permission denied.';
  if (error && error.code === 'ENOENT') return 'This location no longer exists.';
  if (error && error.code === 'ENOTDIR') return 'This path is not a folder.';
  return error && error.message ? error.message : 'This location could not be opened.';
}

function validPath(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 32767 && !value.includes('\0');
}

function expandPath(input) {
  if (input === '~') return os.homedir();
  if (input.startsWith('~/') || input.startsWith('~\\')) return path.join(os.homedir(), input.slice(2));
  return path.resolve(input);
}

async function completeDirectories(input, limit = 12) {
  if (!validPath(input)) return [];
  const resolved = expandPath(input);
  const trailing = /[\\/]$/.test(input);
  const directory = trailing ? resolved : path.dirname(resolved);
  const prefix = trailing ? '' : path.basename(resolved);
  const matches = [];
  const handle = await fs.promises.opendir(directory);
  try {
    for await (const item of handle) {
      if (!item.isDirectory() || !item.name.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase())) continue;
      matches.push(path.join(directory, item.name));
      if (matches.length >= Math.min(20, Math.max(1, limit))) break;
    }
  } finally { try { await handle.close(); } catch { /* Iterator may close the handle. */ } }
  return matches.sort((a, b) => a.localeCompare(b));
}

async function listChildren(input, query = '', limit = 80) {
  if (!validPath(input) || typeof query !== 'string') return [];
  const directory = expandPath(input);
  const target = await fs.promises.stat(directory);
  if (!target.isDirectory()) throw Object.assign(new Error('This path is not a folder.'), { code: 'ENOTDIR' });
  const match = query.trim().toLocaleLowerCase();
  const names = [];
  const handle = await fs.promises.opendir(directory);
  try {
    for await (const item of handle) {
      if (match && !item.name.toLocaleLowerCase().includes(match)) continue;
      names.push(item.name);
      if (names.length >= Math.min(100, Math.max(1, limit))) break;
    }
  } finally { try { await handle.close(); } catch { /* Iterator may close the handle. */ } }
  const entries = await Promise.all(names.map(name => statEntry(directory, name)));
  return entries.sort((a, b) => (Number(b.isDirectory) - Number(a.isDirectory)) || a.name.localeCompare(b.name));
}

async function getPlaces() {
  const home = os.homedir();
  const candidates = [
    ['Home', home, 'home', 'Quick access'],
    ['Desktop', path.join(home, 'Desktop'), 'desktop', 'This computer'],
    ['Documents', path.join(home, 'Documents'), 'documents', 'This computer'],
    ['Downloads', path.join(home, 'Downloads'), 'downloads', 'This computer'],
    ['Pictures', path.join(home, 'Pictures'), 'pictures', 'This computer'],
    ['Music', path.join(home, 'Music'), 'music', 'This computer'],
    ['Videos', path.join(home, 'Videos'), 'videos', 'This computer']
  ];
  const places = [];
  for (const [name, location, icon, group] of candidates) {
    try {
      if ((await fs.promises.stat(location)).isDirectory()) places.push({ name, path: location, icon, group });
    } catch { /* Absent standard folders are omitted. */ }
  }
  if (process.platform === 'win32') {
    const drive = path.parse(home).root;
    places.push({ name: drive.replace(/\\$/, ''), path: drive, icon: 'drive', group: 'Storage', driveLetter: drive.replace(/\\$/, ''), storage: await getStorageInfo(drive) });
  } else {
    places.push({ name: 'Computer', path: '/', icon: 'drive', group: 'Storage', storage: await getStorageInfo('/') });
  }
  return { home, places, platform: process.platform, separator: path.sep };
}

async function inspectFolder(input) {
  if (!validPath(input)) throw new Error('Invalid folder path.');
  const root = expandPath(input);
  if (!(await fs.promises.lstat(root)).isDirectory()) {
    throw Object.assign(new Error('This path is not a folder.'), { code: 'ENOTDIR' });
  }
  const canonicalRoot = await fs.promises.realpath(root);
  const children = [];
  const pending = [canonicalRoot];
  const deadline = Date.now() + 3000;
  let size = 0;
  let visited = 0;
  let incomplete = false;
  let limited = false;
  let contentsLimited = false;

  while (pending.length && !limited) {
    const directory = pending.pop();
    try {
      if (await fs.promises.realpath(directory) !== directory) {
        incomplete = true;
        continue;
      }
      const handle = await fs.promises.opendir(directory);
      for await (const item of handle) {
        if (++visited > 10000 || Date.now() >= deadline) {
          limited = true;
          if (directory === canonicalRoot) contentsLimited = true;
          break;
        }
        if (directory === canonicalRoot) {
          if (children.length < 30) {
            children.push({ name: item.name, isDirectory: item.isDirectory() });
          } else contentsLimited = true;
        }
        const location = path.join(directory, item.name);
        try {
          const stat = await fs.promises.lstat(location);
          if (stat.isDirectory()) pending.push(location);
          else if (stat.isFile()) size += stat.size;
        } catch {
          incomplete = true;
        }
      }
    } catch (error) {
      if (directory === canonicalRoot) throw error;
      incomplete = true;
    }
  }
  children.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
  return { size, children, contentsLimited, limited, incomplete };
}

async function getStorageInfo(location) {
  try {
    const stats = await fs.promises.statfs(location);
    const blockSize = Number(stats.bsize);
    const total = Number(stats.blocks) * blockSize;
    const free = Number(stats.bavail ?? stats.bfree) * blockSize;
    if (!Number.isFinite(total) || !Number.isFinite(free) || total <= 0 || free < 0) return null;
    return { total, free, used: Math.max(0, total - free) };
  } catch { return null; }
}

async function getDrives() {
  if (process.platform === 'win32') {
    // Enumerate mounted drive letters without probing every possible drive or
    // blocking the initial Home view. The script is static; no user path is run.
    const script = "Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Name -match '^[A-Za-z]$' } | Select-Object Name,Root,Description | ConvertTo-Json -Compress";
    try {
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true, timeout: 5000, maxBuffer: 65536
      });
      const parsed = JSON.parse(stdout.trim() || '[]');
      const drives = Array.isArray(parsed) ? parsed : [parsed];
      const filesystemDrives = drives.filter(drive => /^[A-Za-z]$/.test(drive.Name) && new RegExp(`^${drive.Name}:\\\\$`, 'i').test(drive.Root))
        .sort((a, b) => a.Name.localeCompare(b.Name))
      return Promise.all(filesystemDrives.map(async drive => ({
          name: `${drive.Description || 'Local Disk'} (${drive.Name.toUpperCase()}:)`,
          path: drive.Root,
          icon: 'drive',
          group: 'Storage',
          driveLetter: `${drive.Name.toUpperCase()}:`,
          storage: await getStorageInfo(drive.Root)
        })));
    } catch {
      return [];
    }
  }
  if (process.platform === 'darwin') {
    try {
      const names = await fs.promises.readdir('/Volumes');
      return Promise.all(names.map(async name => { const location = path.join('/Volumes', name); return { name, path: location, icon: 'drive', group: 'Storage', storage: await getStorageInfo(location) }; }));
    } catch { return []; }
  }
  return [];
}

async function statEntry(directory, name) {
  const fullPath = path.join(directory, name);
  try {
    // lstat deliberately does not follow symlinks during enumeration.
    const stat = await fs.promises.lstat(fullPath);
    const isDirectory = stat.isDirectory();
    const isSymlink = stat.isSymbolicLink();
    return {
      path: fullPath,
      name,
      isDirectory,
      isSymlink,
      size: stat.isFile() ? stat.size : null,
      modified: stat.mtimeMs,
      kind: isDirectory ? 'Folder' : isSymlink ? 'Link' : path.extname(name).slice(1).toUpperCase() || 'File'
    };
  } catch (error) {
    return { path: fullPath, name, isDirectory: false, isSymlink: false, size: null, modified: null, kind: 'Unavailable', error: describeError(error) };
  }
}

function isPathInside(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function trashItem(input, confirm, moveToSystemTrash) {
  if (!validPath(input) || !path.isAbsolute(input)) throw new Error('Invalid path for Trash.');
  const location = path.resolve(input);
  if (location === path.parse(location).root) throw new Error('A filesystem root cannot be moved to Trash.');
  const original = await fs.promises.lstat(location, { bigint: true });
  if (!original.isFile() && !original.isDirectory()) throw new Error('Only regular files and folders can be moved to Trash.');
  if (!await confirm(location, original.isDirectory())) return 'canceled';

  // Recheck the target after the confirmation dialog, when another process may have replaced it.
  const current = await fs.promises.lstat(location, { bigint: true });
  if (current.dev !== original.dev || current.ino !== original.ino ||
      current.birthtimeNs !== original.birthtimeNs || current.mode !== original.mode) {
    throw new Error('This item changed while awaiting confirmation. Refresh and try again.');
  }
  await moveToSystemTrash(location);
  return 'trashed';
}

async function moveItem(sourceInput, destinationDirectoryInput) {
  if (!validPath(sourceInput) || !validPath(destinationDirectoryInput)) throw new Error('Invalid move path.');
  const source = expandPath(sourceInput);
  const destinationDirectory = expandPath(destinationDirectoryInput);
  const sourceParent = path.dirname(source);
  const sourceName = path.basename(source);
  if (!sourceName || source === path.parse(source).root) throw new Error('A filesystem root cannot be moved.');
  const sourceStat = await fs.promises.lstat(source);
  const destinationStat = await fs.promises.stat(destinationDirectory);
  if (!destinationStat.isDirectory()) throw new Error('The move destination is not a folder.');
  const destination = path.join(destinationDirectory, sourceName);
  if (path.resolve(sourceParent) === path.resolve(destinationDirectory)) return { status: 'unchanged', source, destination };
  if (sourceStat.isDirectory() && !sourceStat.isSymbolicLink() && isPathInside(source, destinationDirectory)) {
    throw new Error('A folder cannot be moved inside itself.');
  }
  try {
    await fs.promises.lstat(destination);
    const collision = new Error(`“${sourceName}” already exists in the destination.`);
    collision.code = 'EEXIST';
    throw collision;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  let copied = false;
  try {
    // Copy-first preserves the source until the complete destination exists.
    // force:false and errorOnExist:true prohibit silent replacement.
    await fs.promises.cp(source, destination, {
      recursive: sourceStat.isDirectory() && !sourceStat.isSymbolicLink(),
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      dereference: false
    });
    copied = true;
    await fs.promises.rm(source, { recursive: sourceStat.isDirectory() && !sourceStat.isSymbolicLink(), force: false });
    return { status: 'moved', source, destination };
  } catch (error) {
    if (copied) {
      try { await fs.promises.rm(destination, { recursive: true, force: true }); } catch { /* Report the original failure. */ }
    }
    throw error;
  }
}

async function moveItems(sourceInputs, destinationDirectoryInput) {
  if (!Array.isArray(sourceInputs) || sourceInputs.length === 0 || sourceInputs.length > 500) throw new Error('Select between 1 and 500 items to move.');
  if (!validPath(destinationDirectoryInput)) throw new Error('Invalid move destination.');
  const destinationDirectory = expandPath(destinationDirectoryInput);
  const destinationStat = await fs.promises.stat(destinationDirectory);
  if (!destinationStat.isDirectory()) throw new Error('The move destination is not a folder.');
  const sources = [...new Set(sourceInputs.map(source => {
    if (!validPath(source)) throw new Error('Invalid move source.');
    return expandPath(source);
  }))];
  const names = new Set();
  for (const source of sources) {
    const name = path.basename(source);
    const nameKey = process.platform === 'win32' ? name.toLocaleLowerCase() : name;
    if (names.has(nameKey)) throw new Error(`More than one selected item is named “${name}”.`);
    names.add(nameKey);
    const sourceStat = await fs.promises.lstat(source);
    const destination = path.join(destinationDirectory, name);
    if (path.resolve(path.dirname(source)) === path.resolve(destinationDirectory)) continue;
    if (sourceStat.isDirectory() && !sourceStat.isSymbolicLink() && isPathInside(source, destinationDirectory)) throw new Error(`“${name}” cannot be moved inside itself.`);
    try {
      await fs.promises.lstat(destination);
      const collision = new Error(`“${name}” already exists in the destination.`);
      collision.code = 'EEXIST';
      throw collision;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const results = [];
  for (const source of sources) results.push(await moveItem(source, destinationDirectory));
  return results;
}

async function copyItems(sourceInputs, destinationDirectoryInput) {
  if (!Array.isArray(sourceInputs) || sourceInputs.length === 0 || sourceInputs.length > 500) throw new Error('Select between 1 and 500 items to copy.');
  if (!validPath(destinationDirectoryInput)) throw new Error('Invalid copy destination.');
  const destinationDirectory = expandPath(destinationDirectoryInput);
  const destinationStat = await fs.promises.stat(destinationDirectory);
  if (!destinationStat.isDirectory()) throw new Error('The copy destination is not a folder.');
  const sources = [...new Set(sourceInputs.map(source => {
    if (!validPath(source)) throw new Error('Invalid copy source.');
    return expandPath(source);
  }))];
  const names = new Set();
  for (const source of sources) {
    const name = path.basename(source);
    const nameKey = process.platform === 'win32' ? name.toLocaleLowerCase() : name;
    if (names.has(nameKey)) throw new Error(`More than one selected item is named “${name}”.`);
    names.add(nameKey);
    const sourceStat = await fs.promises.lstat(source);
    if (!name || source === path.parse(source).root) throw new Error('A filesystem root cannot be copied.');
    if (sourceStat.isDirectory() && !sourceStat.isSymbolicLink() && isPathInside(source, destinationDirectory)) throw new Error(`“${name}” cannot be copied inside itself.`);
    const destination = path.join(destinationDirectory, name);
    try {
      await fs.promises.lstat(destination);
      const collision = new Error(`“${name}” already exists in the destination.`);
      collision.code = 'EEXIST';
      throw collision;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const results = [];
  for (const source of sources) {
    const sourceStat = await fs.promises.lstat(source);
    const destination = path.join(destinationDirectory, path.basename(source));
    await fs.promises.cp(source, destination, {
      recursive: sourceStat.isDirectory() && !sourceStat.isSymbolicLink(),
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      dereference: false
    });
    results.push({ status: 'copied', source, destination });
  }
  return results;
}

async function renameItem(sourceInput, nextName) {
  if (!validPath(sourceInput) || typeof nextName !== 'string' || nextName.trim().length === 0 || nextName.length > 255) throw new Error('Enter a valid file name.');
  const source = expandPath(sourceInput);
  const name = nextName.trim();
  if (name === '.' || name === '..' || /[\\/]/.test(name) || name !== path.basename(name)) throw new Error('A name cannot contain a path separator.');
  if (source === path.parse(source).root) throw new Error('A filesystem root cannot be renamed.');
  const destination = path.join(path.dirname(source), name);
  if (path.resolve(source) === path.resolve(destination)) return { status: 'unchanged', source, destination };
  const sourceStat = await fs.promises.lstat(source);
  try {
    await fs.promises.lstat(destination);
    const collision = new Error(`“${name}” already exists in this folder.`);
    collision.code = 'EEXIST';
    throw collision;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let copied = false;
  try {
    await fs.promises.cp(source, destination, {
      recursive: sourceStat.isDirectory() && !sourceStat.isSymbolicLink(), force: false, errorOnExist: true, preserveTimestamps: true, dereference: false
    });
    copied = true;
    await fs.promises.rm(source, { recursive: sourceStat.isDirectory() && !sourceStat.isSymbolicLink(), force: false });
    return { status: 'renamed', source, destination };
  } catch (error) {
    if (copied) { try { await fs.promises.rm(destination, { recursive: true, force: true }); } catch { /* Report the original failure. */ } }
    throw error;
  }
}

async function createFolder(parentInput, name) {
  if (!validPath(parentInput) || typeof name !== 'string' || name.trim().length === 0 || name.length > 255) throw new Error('Enter a valid folder name.');
  const parent = expandPath(parentInput);
  const folderName = name.trim();
  if (folderName === '.' || folderName === '..' || /[\\/]/.test(folderName) || folderName !== path.basename(folderName)) throw new Error('A name cannot contain a path separator.');
  const parentStat = await fs.promises.stat(parent);
  if (!parentStat.isDirectory()) throw new Error('Create a folder inside an existing folder.');
  const destination = path.join(parent, folderName);
  try {
    await fs.promises.mkdir(destination, { recursive: false });
    return { status: 'created', destination };
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`“${folderName}” already exists in this folder.`);
    throw error;
  }
}

async function previewFile(input) {
  if (!validPath(input)) throw new Error('Invalid preview path.');
  const location = expandPath(input);
  try {
    const stat = await fs.promises.lstat(location);
    if (stat.isSymbolicLink()) return { type: 'unsupported', reason: 'Links are not read for preview.' };
    if (stat.isDirectory()) {
      const entries = await listChildren(location, '', 40);
      const folders = entries.filter(entry => entry.isDirectory).length;
      const files = entries.length - folders;
      return { type: 'folder', entries: entries.map(entry => ({ name: entry.name, kind: entry.kind, isDirectory: entry.isDirectory })), folders, files, limited: entries.length >= 40 };
    }
    return await previewRegularFile(location, stat);
  } catch (error) {
    if (['EACCES', 'EPERM'].includes(error.code)) return {
      type: 'error', code: 'access-denied', systemCode: error.code,
      message: 'The operating system denied permission to preview this item. Check its permissions and allow Sorlo access to its location, then retry.'
    };
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return {
      type: 'error', code: 'missing', systemCode: error.code,
      message: 'This item is no longer available at this location. It may have been moved, removed, or disconnected.'
    };
    throw error;
  }
}

async function searchFileContents(inputs, query) {
  if (!Array.isArray(inputs) || inputs.length > 500 || typeof query !== 'string' || !query.trim()) return [];
  const needle = query.trim().toLocaleLowerCase();
  const results = [];
  for (const input of inputs) {
    if (!validPath(input)) continue;
    const location = expandPath(input);
    if (!isTextFile(location)) continue;
    try {
      const stat = await fs.promises.lstat(location);
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
      const text = await fs.promises.readFile(location, 'utf8');
      const index = text.toLocaleLowerCase().indexOf(needle);
      if (index < 0) continue;
      const start = Math.max(0, index - 60); const end = Math.min(text.length, index + needle.length + 100);
      results.push({ path: location, snippet: text.slice(start, end).replace(/\s+/g, ' ').trim() });
    } catch { /* An unreadable file is skipped and never treated as a match. */ }
  }
  return results;
}

async function searchFolder(input, query, includeContents = false, isCanceled = () => false) {
  if (!validPath(input) || typeof query !== 'string' || !query.trim()) throw new Error('Invalid folder search.');
  const root = expandPath(input);
  const needle = query.trim().normalize('NFC').toLocaleLowerCase();
  const directories = [root];
  const entries = [];
  let inspected = 0;
  let contentFiles = 0;
  let skipped = 0;
  let contentLimited = false;
  for (let index = 0; index < directories.length; index++) {
    if (isCanceled()) break;
    const directory = directories[index];
    try {
      const handle = await fs.promises.opendir(directory);
      for await (const item of handle) {
        if (isCanceled()) return { entries: [], skipped: 0, limited: false };
        if (inspected++ >= 50000 || entries.length >= 2000) {
          return { entries, skipped, limited: true };
        }
        const location = path.join(directory, item.name);
        if (item.isDirectory()) directories.push(location);
        const nameMatches = item.name.normalize('NFC').toLocaleLowerCase().includes(needle);
        let snippet;
        if (!nameMatches && includeContents && item.isFile() && isTextFile(location)) {
          if (contentFiles < 500) {
            contentFiles++;
            const [match] = await searchFileContents([location], query);
            snippet = match?.snippet;
          } else contentLimited = true;
        }
        if (nameMatches || snippet !== undefined) {
          entries.push({ ...await statEntry(directory, item.name), snippet });
        }
      }
    } catch (error) {
      if (index === 0) throw error;
      skipped++;
    }
  }
  return { entries, skipped, limited: contentLimited };
}

async function analyzeStorage(input) {
  if (!validPath(input)) throw new Error('Invalid storage path.');
  const root = expandPath(input);
  const rootStat = await fs.promises.stat(root);
  if (!rootStat.isDirectory()) throw new Error('Storage analysis requires a folder or volume.');
  const queue = [{ location: root, depth: 0 }];
  const files = [];
  let inspected = 0; let denied = 0; let limited = false;
  while (queue.length && inspected < 5000) {
    const { location, depth } = queue.shift();
    let handle;
    try { handle = await fs.promises.opendir(location); }
    catch { denied++; continue; }
    try {
      for await (const item of handle) {
        if (inspected++ >= 5000) { limited = true; break; }
        const child = path.join(location, item.name);
        try {
          const stat = await fs.promises.lstat(child);
          if (stat.isSymbolicLink()) continue;
          if (stat.isDirectory() && depth < 8) queue.push({ location: child, depth: depth + 1 });
          else if (stat.isFile()) files.push({ path: child, name: item.name, size: stat.size, modified: stat.mtimeMs });
        } catch { denied++; }
      }
    } finally { try { await handle.close(); } catch { /* Iterator may close it. */ } }
  }
  files.sort((a, b) => b.size - a.size);
  return { files: files.slice(0, 100), inspected, denied, limited: limited || queue.length > 0, totalBytes: files.reduce((sum, file) => sum + file.size, 0) };
}

module.exports = { describeError, validPath, expandPath, completeDirectories, listChildren, inspectFolder, getPlaces, getDrives, statEntry, isPathInside, trashItem, moveItem, moveItems, copyItems, renameItem, createFolder, previewFile, searchFileContents, searchFolder, analyzeStorage };
