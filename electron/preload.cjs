const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gesecoleDesktop', {
  isDesktop: true,
  getAppVersion: () => ipcRenderer.invoke('gesecole:app-version'),
  checkForUpdates: () => ipcRenderer.invoke('gesecole:check-update'),
  installUpdate: () => ipcRenderer.invoke('gesecole:install-update'),
  onUpdateStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('gesecole:update-status', listener);
    return () => ipcRenderer.removeListener('gesecole:update-status', listener);
  },
});
