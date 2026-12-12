const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pv', { onHtml: (fn) => ipcRenderer.on('preview:html', (_e, o) => fn(o)), onShot: (fn) => ipcRenderer.on('preview:shot', (_e, u) => fn(u)), onHide: (fn) => ipcRenderer.on('preview:hide', () => fn()), ready: () => ipcRenderer.send('preview:ready') });
