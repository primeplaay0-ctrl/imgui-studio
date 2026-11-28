const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('imguiStudioDesktop', {
  saveLayout: (layout) => ipcRenderer.invoke('save-layout', layout)
});
