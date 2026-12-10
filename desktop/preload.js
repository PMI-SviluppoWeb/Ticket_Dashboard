const { contextBridge, ipcRenderer } = require("electron");

// Unica superficie esposta alla pagina web: niente Node nel renderer.
contextBridge.exposeInMainWorld("ticketDesktop", {
  getConfig: () => ipcRenderer.invoke("config:get"),
  setServerUrl: (url) => ipcRenderer.invoke("config:set-server", url),
  retry: () => ipcRenderer.invoke("app:retry"),
  openSettings: () => ipcRenderer.invoke("app:open-settings"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  notify: (payload) => ipcRenderer.send("app:notify", payload),
  setBadge: (count) => ipcRenderer.send("app:badge", count),
});
