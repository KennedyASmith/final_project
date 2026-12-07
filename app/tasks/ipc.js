'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { fileURLToPath } = require('node:url');
const { validateDraft } = require('./schema');
const { metadataReader } = require('./reader');
const { previewTask } = require('./engine');
const { TaskStore } = require('./store');

function registerFolderTasks(ipcMain, { storagePath, dialog, BrowserWindow }) {
  const store = new TaskStore(storagePath);
  function guard(event) {
    const frame = event.senderFrame;
    let trusted = false;
    try { trusted = Boolean(frame && frame === event.sender.mainFrame && new URL(frame.url).protocol === 'file:' && fileURLToPath(frame.url) === path.join(__dirname, '..', 'index.html')); } catch { /* Invalid sender URL. */ }
    if (!trusted || event.sender.isDestroyed?.()) throw new Error('Folder Tasks is available only in the main file manager window.');
  }
  async function checkedDraft(input) {
    const draft = validateDraft(input);
    draft.scope = (await metadataReader.directory(draft.scope)).path;
    for (const rule of draft.rules) if (['copy', 'move'].includes(rule.action) && rule.destination) rule.destination = (await metadataReader.directory(rule.destination)).path;
    return draft;
  }
  async function pick(event, options) {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const selected = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    return selected.canceled ? null : selected.filePaths;
  }
  ipcMain.handle('tasks:list', event => { guard(event); return store.list(); });
  ipcMain.handle('tasks:save', async (event, input) => { guard(event); return store.save(await checkedDraft(input)); });
  ipcMain.handle('tasks:preview', (event, input, samples) => { guard(event); return previewTask(input, samples); });
  ipcMain.handle('tasks:pick-folder', async event => {
    guard(event);
    const paths = await pick(event, { title: 'Choose a Folder Tasks location', properties: ['openDirectory'] });
    if (!paths?.length) return null;
    return (await metadataReader.directory(await fs.realpath(paths[0]))).path;
  });
  ipcMain.handle('tasks:pick-samples', async (event, input) => {
    guard(event);
    const scope = (await metadataReader.directory(input)).path;
    const paths = await pick(event, { title: 'Choose up to 100 sample files in this folder', defaultPath: scope, properties: ['openFile', 'multiSelections'] });
    if (paths === null) return null;
    if (!paths?.length || paths.length > 100) throw new Error('Choose between 1 and 100 sample files.');
    for (const sample of paths) {
      const file = await metadataReader.file(sample);
      if (path.dirname(file.path) !== scope) throw new Error('Samples must be directly inside the selected folder.');
    }
    return paths;
  });
  return store;
}
module.exports = { registerFolderTasks };
