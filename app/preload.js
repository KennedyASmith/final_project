'use strict';

const { contextBridge, ipcRenderer } = require('electron');
let nextId = 0;
const frameId = `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
function id() { return `r${frameId}_${++nextId}`; }

if (process.isMainFrame) contextBridge.exposeInMainWorld('folderTasks', {
  list: () => ipcRenderer.invoke('tasks:list'),
  save: draft => ipcRenderer.invoke('tasks:save', draft),
  preview: (draft, samples) => ipcRenderer.invoke('tasks:preview', draft, samples),
  pickFolder: () => ipcRenderer.invoke('tasks:pick-folder'),
  pickSamples: scope => ipcRenderer.invoke('tasks:pick-samples', scope)
});

if (process.isMainFrame) contextBridge.exposeInMainWorld('askSorlo', {
  settings: () => ipcRenderer.invoke('ask:settings'),
  session: conversation => ipcRenderer.invoke('ask:session', conversation),
  revoke: () => ipcRenderer.invoke('ask:revoke'),
  run: input => ipcRenderer.invoke('ask:run', input),
  hostedPreview: request => ipcRenderer.invoke('ask:preview-hosted', request),
  runHosted: (request, token, permission) => ipcRenderer.invoke('ask:run-hosted', request, token, permission),
  stop: (request, hostedOnly) => ipcRenderer.invoke('ask:stop', request, hostedOnly),
  sourceStatus: paths => ipcRenderer.invoke('ask:sources-status', paths),
  onProgress: callback => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('ask:progress', handler);
    return () => ipcRenderer.removeListener('ask:progress', handler);
  }
});

contextBridge.exposeInMainWorld('filemeadow', {
  getPlaces: () => ipcRenderer.invoke('fm:places'),
  getDrives: () => ipcRenderer.invoke('fm:drives'),
  getFavorites: () => ipcRenderer.invoke('fm:favorites-list'),
  getFavoriteDetails: () => ipcRenderer.invoke('fm:favorites-details'),
  setFavorite: (location, favorite) => ipcRenderer.invoke('fm:favorites-set', location, favorite),
  reorderFavorite: (location, target, after) => ipcRenderer.invoke('fm:favorites-reorder', location, target, after),
  importFavorites: locations => ipcRenderer.invoke('fm:favorites-import', locations),
  completeDirectories: location => ipcRenderer.invoke('fm:complete-directories', location),
  listChildren: (location, query) => ipcRenderer.invoke('fm:list-children', location, query),
  previewFile: location => ipcRenderer.invoke('fm:preview', location),
  searchFileContents: (locations, query) => ipcRenderer.invoke('fm:search-contents', locations, query),
  analyzeStorage: location => ipcRenderer.invoke('fm:analyze-storage', location),
  systemIcon: (location, size) => ipcRenderer.invoke('fm:system-icon', location, size),
  imageThumbnail: (location, size) => ipcRenderer.invoke('fm:image-thumbnail', location, size),
  videoThumbnail: (location, size) => ipcRenderer.invoke('fm:video-thumbnail', location, size),
  moveItem: (source, destinationDirectory) => ipcRenderer.invoke('fm:move', source, destinationDirectory),
  moveItems: (sources, destinationDirectory) => ipcRenderer.invoke('fm:move-many', sources, destinationDirectory),
  copyItems: (sources, destinationDirectory) => ipcRenderer.invoke('fm:copy-many', sources, destinationDirectory),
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
