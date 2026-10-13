import { contextBridge, ipcRenderer } from 'electron'

// The renderer has no filesystem or Node access. It gets two things:
// 1. a MessagePort to the core process, forwarded into the page's main world
//    (contextBridge cannot pass ports, window.postMessage can);
// 2. native folder and file pickers that return the chosen path;
// 3. a notice when the core process has stopped.
ipcRenderer.on('core-port', (event) => {
  window.postMessage('organoid:core-port', '*', event.ports)
})

contextBridge.exposeInMainWorld('organoid', {
  chooseFolder: (title: string, defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:chooseFolder', title, defaultPath),
  chooseFile: (title: string): Promise<string | null> => ipcRenderer.invoke('dialog:openFile', title),
  chooseSaveFile: (title: string, defaultName?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:saveFile', title, defaultName),
  onCoreExited: (listener: () => void): void => {
    ipcRenderer.on('core-exited', () => listener())
  },
})
