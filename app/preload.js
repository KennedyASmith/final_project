'use strict';

const { contextBridge, ipcRenderer } = require('electron');
let nextId = 0;
const frameId = `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
function id() { return `r${frameId}_${++nextId}`; }

contextBridge.exposeInMainWorld('filemeadow', {
  getPlaces: () => ipcRenderer.invoke('fm:places'),
  getDrives: () => ipcRenderer.invoke('fm:drives'),
  completeDirectories: location => ipcRenderer.invoke('fm:complete-directories', location),
  listChildren: (location, query) => ipcRenderer.invoke('fm:list-children', location, query),
  inspectFolder: location => ipcRenderer.invoke('fm:inspect-folder', location),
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
