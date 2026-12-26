const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mobHost', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.send('settings:set', patch),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  onSettings: (fn) => ipcRenderer.on('settings', (_e, s) => fn(s)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, c) => fn(c)),
  setPointerOver: (over) => ipcRenderer.send('pointer:over', over),
  getLocalCursor: () => ipcRenderer.invoke('pointer:get-local-cursor'),
  setExpanded: (on) => ipcRenderer.send('window:expand', on),
  setFocusable: (on) => ipcRenderer.send('window:focusable', Boolean(on)),
  reportState: (name) => ipcRenderer.send('state', name),
  openDashboard: () => ipcRenderer.send('dashboard:open'),
  getShortcutStatus: () => ipcRenderer.invoke('shortcut:get-status'),
  setShortcut: (accel) => ipcRenderer.invoke('shortcut:set', accel),
  onShortcutStatus: (fn) => {
    const handler = (_e, st) => fn(st);
    ipcRenderer.on('shortcut:status', handler);
    return () => ipcRenderer.removeListener('shortcut:status', handler);
  },
  onScanFinished: (fn) => {
    const handler = (_e, info) => fn(info);
    ipcRenderer.on('scan:finished', handler);
    return () => ipcRenderer.removeListener('scan:finished', handler);
  },
});

contextBridge.exposeInMainWorld('scanHost', {
  getConfig: () => ipcRenderer.invoke('scan:config:get'),
  saveConfig: (patch) => ipcRenderer.invoke('scan:config:save', patch),
  saveApiKey: (key, provider) => ipcRenderer.invoke('scan:apikey:save', key, provider),
  clearApiKey: (provider) => ipcRenderer.invoke('scan:apikey:clear', provider),
  checkOllama: (url) => ipcRenderer.invoke('scan:ollama:check', url),
  listApiModels: (params) => ipcRenderer.invoke('scan:api:models', params),
  discoverModels: (params) => ipcRenderer.invoke('scan:provider:models', params),
  testApi: (params) => ipcRenderer.invoke('scan:api:test', params),
  testProvider: (params) => ipcRenderer.invoke('scan:provider:test', params),
  captureToMemory: () => ipcRenderer.invoke('scan:capture-memory'),
  selectRegion: () => ipcRenderer.invoke('scan:select-region'),
  attachImage: (payload) => ipcRenderer.invoke('scan:attach-image', payload),
  analyze: (payload) => ipcRenderer.invoke('scan:analyze', payload),
  onStage: (fn) => {
    const handler = (_e, data) => fn(data);
    ipcRenderer.on('scan:stream:stage', handler);
    return () => ipcRenderer.removeListener('scan:stream:stage', handler);
  },
  onChunk: (fn) => {
    const handler = (_e, data) => fn(data);
    ipcRenderer.on('scan:stream:chunk', handler);
    return () => ipcRenderer.removeListener('scan:stream:chunk', handler);
  },
  cancel: () => ipcRenderer.send('scan:cancel'),
  clearHistory: () => ipcRenderer.send('scan:clear-history'),
  clearMemory: () => ipcRenderer.send('scan:clear-memory'),
});

contextBridge.exposeInMainWorld('dashboardHost', {
  getState: () => ipcRenderer.invoke('dashboard:state:get'),
  onState: (fn) => ipcRenderer.on('dashboard:state', (_e, s) => fn(s)),
  triggerCommand: (name) => ipcRenderer.send('dashboard:command', name),
  resetSettings: () => ipcRenderer.invoke('dashboard:settings:reset'),
  getDiagnostics: () => ipcRenderer.invoke('dashboard:diagnostics'),
  startBeeScan: () => ipcRenderer.send('dashboard:start-scan'),
  close: () => ipcRenderer.send('dashboard:close'),
});
