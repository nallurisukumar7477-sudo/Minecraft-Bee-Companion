const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('selectorHost', {
  onInit: (fn) => ipcRenderer.on('selector:init', (_e, payload) => fn(payload)),
  confirm: (rect) => ipcRenderer.send('selector:confirm', rect),
  cancel: () => ipcRenderer.send('selector:cancel'),
});
