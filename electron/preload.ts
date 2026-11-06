import { contextBridge, ipcRenderer } from 'electron'

// The renderer has no filesystem or Node access. It gets:
// 1. a MessagePort to the core process, forwarded into the page's main world
//    (contextBridge cannot pass ports, window.postMessage can);
// 2. native folder and file pickers that return the chosen path;
// 3. a notice when the core process has stopped;
// 4. a notice when the app menu's Settings… (⌘,) is chosen;
// 5. a way to report the applied theme, so the window opens in it next time;
// 6. a project folder shown in Finder, or (a library project) moved to the Trash.
ipcRenderer.on('core-port', (event) => {
  window.postMessage('organoid:core-port', '*', event.ports)
})

contextBridge.exposeInMainWorld('organoid', {
  chooseFolder: (
    title: string,
    options?: { defaultPath?: string; message?: string; buttonLabel?: string },
  ): Promise<string | null> => ipcRenderer.invoke('dialog:chooseFolder', title, options),
  chooseFile: (title: string): Promise<string | null> => ipcRenderer.invoke('dialog:openFile', title),
  chooseSaveFile: (title: string, defaultName?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:saveFile', title, defaultName),
  revealProject: (projectDir: string): Promise<void> => ipcRenderer.invoke('project:reveal', projectDir),
  trashProject: (projectDir: string, name: string): Promise<boolean> =>
    ipcRenderer.invoke('project:trash', projectDir, name),
  onCoreExited: (listener: () => void): void => {
    ipcRenderer.on('core-exited', () => listener())
  },
  reportAppearance: (report: { theme: string; resolved: string; background: string }): void => {
    ipcRenderer.send('appearance', report)
  },
  onOpenSettings: (listener: () => void): (() => void) => {
    const handler = () => listener()
    ipcRenderer.on('open-settings', handler)
    return () => ipcRenderer.off('open-settings', handler)
  },
})
