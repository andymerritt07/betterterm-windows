// The only bridge between the window and the rest of the app.
const { contextBridge, ipcRenderer, clipboard } = require('electron');

contextBridge.exposeInMainWorld('bt', {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  send: (channel, ...args) => ipcRenderer.send(channel, ...args),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, payload) => fn(payload)),
  clipboard: { read: () => clipboard.readText(), write: (t) => clipboard.writeText(t) },
});
