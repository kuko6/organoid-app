import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  MessageChannelMain,
  utilityProcess,
  type UtilityProcess,
} from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { CoreControlMessage } from '../src/core/protocol'

const here = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIST = path.join(here, '..', 'dist')
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

let window: BrowserWindow | null = null
let core: UtilityProcess | null = null

function sendToCore(message: CoreControlMessage, transfer?: Electron.MessagePortMain[]) {
  core?.postMessage(message, transfer)
}

function startCore() {
  // Model packages live in the repo's git-ignored models/ during development.
  // A packaged app will ship them as a resource beside the asar (the
  // distribution milestone).
  const modelsDir = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(app.getAppPath(), 'models')
  const args = [`--user-data=${app.getPath('userData')}`, `--models-dir=${modelsDir}`]
  core = utilityProcess.fork(path.join(here, 'core.js'), args, {
    serviceName: 'Organoid core',
  })
  core.on('exit', (code) => {
    console.error(`Core process exited with code ${code}`)
    core = null
  })
}

// Every page load (including a dev reload) gets its own channel to the core;
// the renderer can't create one itself.
function connectRendererToCore(target: BrowserWindow) {
  if (!core) startCore()
  const { port1, port2 } = new MessageChannelMain()
  sendToCore({ type: 'connect' }, [port1])
  target.webContents.postMessage('core-port', null, [port2])
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#050506',
    title: 'Organoid app',
    webPreferences: {
      preload: path.join(here, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Keep the sandbox on. vite-plugin-electron emits the preload as
      // CommonJS but names it .mjs; a sandboxed preload runs as a plain
      // script, so the extension is ignored. With the sandbox off, Electron
      // loads .mjs as ESM, `require` is undefined and window.organoid is
      // never exposed.
      sandbox: true,
    },
  })
  const target = window
  target.webContents.on('did-finish-load', () => connectRendererToCore(target))
  if (DEV_SERVER_URL) void target.loadURL(DEV_SERVER_URL)
  else void target.loadFile(path.join(RENDERER_DIST, 'index.html'))
  target.on('closed', () => {
    window = null
  })
}

// Native folder picker. A folder chosen here is granted to the core, which
// refuses to read anything the user did not pick (or open before).
ipcMain.handle('dialog:chooseFolder', async (event, title: unknown, defaultPath: unknown) => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const options: Electron.OpenDialogOptions = {
    title: typeof title === 'string' ? title : 'Choose a folder',
    properties: ['openDirectory', 'createDirectory'],
    ...(typeof defaultPath === 'string' ? { defaultPath } : {}),
  }
  const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  const chosen = result.filePaths[0]
  sendToCore({ type: 'grant', path: chosen })
  return chosen
})

// Native file pickers for template files (JSON). Like folders, a file chosen
// here is granted to the core, which then reads or writes exactly that file.
const JSON_FILTERS: Electron.FileFilter[] = [{ name: 'Template', extensions: ['json'] }]

ipcMain.handle('dialog:openFile', async (event, title: unknown) => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const options: Electron.OpenDialogOptions = {
    title: typeof title === 'string' ? title : 'Choose a file',
    properties: ['openFile'],
    filters: JSON_FILTERS,
  }
  const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  const chosen = result.filePaths[0]
  sendToCore({ type: 'grant', path: chosen })
  return chosen
})

ipcMain.handle('dialog:saveFile', async (event, title: unknown, defaultName: unknown) => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const options: Electron.SaveDialogOptions = {
    title: typeof title === 'string' ? title : 'Save as',
    filters: JSON_FILTERS,
    ...(typeof defaultName === 'string' ? { defaultPath: defaultName } : {}),
  }
  const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return null
  sendToCore({ type: 'grant', path: result.filePath })
  return result.filePath
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('before-quit', () => {
  core?.kill()
})

void app.whenReady().then(() => {
  startCore()
  createWindow()
})
