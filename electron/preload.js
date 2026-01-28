const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("aiBridge", {
  getAction: (observation) => ipcRenderer.invoke("ai:getAction", observation),
  detect: (imageData) => ipcRenderer.invoke("cv:detect", imageData),
});
