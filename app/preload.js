'use strict';

const { contextBridge, ipcRenderer } = require('electron');
let nextId = 0;
const frameId = `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
function id() { return `r${frameId}_${++nextId}`; }

function localPreference(key) {
  try { return localStorage.getItem(key) || undefined; } catch { return undefined; }
}

if (process.isMainFrame) contextBridge.exposeInMainWorld('folderTasks', {
  list: () => ipcRenderer.invoke('tasks:list'),
  save: draft => ipcRenderer.invoke('tasks:save', draft),
  preview: (draft, samples) => ipcRenderer.invoke('tasks:preview', draft, samples),
  runAI: input => ipcRenderer.invoke('ask:task-model', input),
  pickFolder: () => ipcRenderer.invoke('tasks:pick-folder'),
  pickSamples: scope => ipcRenderer.invoke('tasks:pick-samples', scope)
});

if (process.isMainFrame) contextBridge.exposeInMainWorld('askSorlo', {
  openLink: url => ipcRenderer.invoke('ask:open-link', url),
  accessList: () => ipcRenderer.invoke('ask:access-list'),
  setAccess: (paths, allowed) => ipcRenderer.invoke('ask:access-set', paths, allowed),
  signIn: () => ipcRenderer.invoke('ask:sign-in'),
  cancelSignIn: () => ipcRenderer.invoke('ask:cancel-sign-in'),
  signOut: () => ipcRenderer.invoke('ask:sign-out'),
  models: provider => ipcRenderer.invoke('ask:models', provider),
  accountPage: provider => ipcRenderer.invoke('ask:account-page', provider),
  settings: () => ipcRenderer.invoke('ask:settings'),
  configure: input => ipcRenderer.invoke('ask:configure', input),
  send: (request, token) => ipcRenderer.invoke('ask:send', request, token),
  toolDecision: (request, decision) => ipcRenderer.invoke('ask:tool-decision', request, decision),
  undoChange: change => ipcRenderer.invoke('ask:undo-change', change),
  session: (conversation, previous) => ipcRenderer.invoke('ask:session', conversation, previous),
  run: input => ipcRenderer.invoke('ask:run', input),
  stop: request => ipcRenderer.invoke('ask:stop', request),
  sourceStatus: paths => ipcRenderer.invoke('ask:sources-status', paths),
  onProgress: callback => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ask:progress', handler);
    return () => ipcRenderer.removeListener('ask:progress', handler);
  },
  onToolRequest: callback => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ask:tool-request', handler);
    return () => ipcRenderer.removeListener('ask:tool-request', handler);
  },
  onToolComplete: callback => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ask:tool-complete', handler);
    return () => ipcRenderer.removeListener('ask:tool-complete', handler);
  }
});

contextBridge.exposeInMainWorld('filemeadow', {
  chooseBackground: () => ipcRenderer.invoke('fm:choose-background'),
  chooseSetupFolder: purpose => ipcRenderer.invoke('fm:choose-setup-folder', purpose),
  canOpenFolder: location => ipcRenderer.invoke('fm:can-open-folder', location),
  getPlaces: () => ipcRenderer.invoke('fm:places'),
  getDrives: () => ipcRenderer.invoke('fm:drives'),
  getFavorites: () => ipcRenderer.invoke('fm:favorites-list'),
  getFavoriteDetails: () => ipcRenderer.invoke('fm:favorites-details'),
  setFavorite: (location, favorite) => ipcRenderer.invoke('fm:favorites-set', location, favorite),
  reorderFavorite: (location, target, after) => ipcRenderer.invoke('fm:favorites-reorder', location, target, after),
  importFavorites: locations => ipcRenderer.invoke('fm:favorites-import', locations),
  completeDirectories: location => ipcRenderer.invoke('fm:complete-directories', location),
  listChildren: (location, query) => ipcRenderer.invoke('fm:list-children', location, query),
  inspectFolder: location => ipcRenderer.invoke('fm:inspect-folder', location),
  localSummary: location => ipcRenderer.invoke('fm:local-summary', location, { model: localPreference('sorlo.local-model'), style: localPreference('sorlo.summary-style') }),
  previewFile: location => ipcRenderer.invoke('fm:preview', location),
  searchFolder: (location, query, includeContents) => ipcRenderer.invoke('fm:search-folder', location, query, includeContents),
  searchFileContents: (locations, query) => ipcRenderer.invoke('fm:search-contents', locations, query),
  analyzeStorage: location => ipcRenderer.invoke('fm:analyze-storage', location),
  systemIcon: (location, size) => ipcRenderer.invoke('fm:system-icon', location, size),
  imageThumbnail: (location, size) => ipcRenderer.invoke('fm:image-thumbnail', location, size),
  videoThumbnail: (location, size) => ipcRenderer.invoke('fm:video-thumbnail', location, size),
  moveItem: (source, destinationDirectory) => ipcRenderer.invoke('fm:move', source, destinationDirectory),
  moveItems: (sources, destinationDirectory) => ipcRenderer.invoke('fm:move-many', sources, destinationDirectory),
  copyItems: (sources, destinationDirectory) => ipcRenderer.invoke('fm:copy-many', sources, destinationDirectory),
  trashItem: (source) => ipcRenderer.invoke('fm:trash', source),
  renameItem: (source, nextName) => ipcRenderer.invoke('fm:rename', source, nextName),
  createFolder: (parent, name) => ipcRenderer.invoke('fm:create-folder', parent, name),
  openPath: location => ipcRenderer.invoke('fm:open', location),
  openWith: location => ipcRenderer.invoke('fm:open-with', location),
  openFolderWindow: location => ipcRenderer.invoke('fm:open-window', location),
  copyPath: location => ipcRenderer.invoke('fm:copy-path', location),
  revealPath: location => ipcRenderer.invoke('fm:reveal', location),
  scan: (location, onEvent) => {
    const requestId = id();
    const listener = (_event, payload) => {
      if (payload.id !== requestId) return;
      onEvent(payload);
      if (payload.type === 'end' || payload.type === 'error') ipcRenderer.removeListener('fm:scan-event', listener);
    };
    ipcRenderer.on('fm:scan-event', listener);
    ipcRenderer.send('fm:scan', { id: requestId, path: location });
    return () => { ipcRenderer.removeListener('fm:scan-event', listener); ipcRenderer.send('fm:scan-cancel', requestId); };
  },
  watch: (location, onEvent) => {
    const requestId = id();
    const listener = (_event, payload) => { if (payload.id === requestId) onEvent(payload); };
    ipcRenderer.on('fm:watch-event', listener);
    ipcRenderer.send('fm:watch', { id: requestId, path: location });
    return () => { ipcRenderer.removeListener('fm:watch-event', listener); ipcRenderer.send('fm:watch-stop', requestId); };
  }
});
