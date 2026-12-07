"use strict";
const { contextBridge, ipcRenderer } = require("electron");
// This preload is attached exclusively to the packaged setup screen.
contextBridge.exposeInMainWorld(
  "workshopSetup",
  Object.freeze({
    status: () => ipcRenderer.invoke("setup:status"),
    connect: (origin) => ipcRenderer.invoke("setup:connect", origin),
  }),
);
