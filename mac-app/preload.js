'use strict';
// Brücke zwischen Oberfläche und Hauptprozess (Handy-Fernbedienung)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('DubBridge', {
  start: () => ipcRenderer.invoke('remote-start'),
  stop: () => ipcRenderer.invoke('remote-stop'),
  info: () => ipcRenderer.invoke('remote-info'),
  state: (s) => ipcRenderer.send('remote-state', s),
  onCmd: (fn) => { ipcRenderer.on('remote-cmd', (e, c) => fn(c)); }
});
