import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MessageChannelMain,
  nativeTheme,
  session,
  shell,
  utilityProcess,
  type UtilityProcess,
} from 'electron'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { PROJECT_FILE, PROJECT_LIBRARY_FOLDER } from '../src/core/project/constants'
import type { CoreControlMessage } from '../src/core/protocol'
import {
  applyReport,
  DEFAULT_APPEARANCE,
  launchBackground,
  loadAppearance,
  readReport,
  saveAppearance,
  type Appearance,
} from './appearance'

// The app was called Organoid ("organoid-app"), and Electron names the
// folder holding the project library, templates and preferences after the
// app. Pinned before anything reads it, so renaming the app keeps them.
app.setPath('userData', path.join(app.getPath('appData'), 'organoid-app'))
app.setName('Outliner')

const here = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIST = path.join(here, '..', 'dist')
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

let window: BrowserWindow | null = null
let core: UtilityProcess | null = null
/** Set on quit, when the core is stopped on purpose. */
let quitting = false
/** How long a quit waits for the core to finish its saves before stopping it anyway (ms). */
const CORE_STOP_TIMEOUT_MS = 5000
/** The person's theme as the page last reported it (appearance.ts); read once the app is ready. */
let appearance: Appearance = DEFAULT_APPEARANCE
const appearanceFile = () => path.join(app.getPath('userData'), 'appearance.json')

function sendToCore(message: CoreControlMessage, transfer?: Electron.MessagePortMain[]) {
  core?.postMessage(message, transfer)
}

function startCore() {
  // Model packages live in the repo's git-ignored models/ during development.
  // A packaged app carries them as a resource beside the asar
  // (electron-builder.yml, extraResources).
  const modelsDir = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(app.getAppPath(), 'models')
  const args = [`--user-data=${app.getPath('userData')}`, `--models-dir=${modelsDir}`]
  core = utilityProcess.fork(path.join(here, 'core.js'), args, {
    serviceName: 'Outliner core',
  })
  core.on('exit', (code) => {
    if (!quitting) console.error(`Core process exited with code ${code}`)
    core = null
    // The page's calls in flight would never be answered: tell it, so it can
    // fail them and offer a reload (which starts a new core, see below).
    if (!quitting && window && !window.isDestroyed()) window.webContents.send('core-exited')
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
    // The page's own window colour, so a light theme doesn't open on a dark frame.
    backgroundColor: launchBackground(appearance, nativeTheme.shouldUseDarkColors),
    title: 'Outliner',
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
  // The page crashed or was killed: without this the window just stays blank.
  // Ask rather than reload at once, so a page that crashes on load can't loop.
  // The reloaded page connects to the same core, whose saves in flight finish.
  target.webContents.on('render-process-gone', (_event, details) => {
    // A page killed while the app quits is expected, not a crash.
    if (details.reason === 'clean-exit' || quitting) return
    console.error(`Renderer process gone: ${details.reason} (exit code ${details.exitCode})`)
    void dialog
      .showMessageBox(target, {
        type: 'error',
        message: 'The window stopped working',
        detail: 'Everything saved before that is safe; the latest edits may not have been saved.',
        buttons: ['Reload', 'Quit'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (target.isDestroyed()) return
        if (response === 0) target.webContents.reload()
        else app.quit()
      })
  })
  if (DEV_SERVER_URL) void target.loadURL(DEV_SERVER_URL)
  else void target.loadFile(path.join(RENDERER_DIST, 'index.html'))
  target.on('closed', () => {
    window = null
  })
}

// Native folder picker. A folder chosen here is granted to the core, which
// refuses to read anything the user did not pick (or open before). macOS
// doesn't show a picker's title, so the page can add a message above the
// folders and name the button.
ipcMain.handle('dialog:chooseFolder', async (event, title: unknown, extra: unknown) => {
  const owner = BrowserWindow.fromWebContents(event.sender)
  const { defaultPath, message, buttonLabel } = (typeof extra === 'object' && extra !== null ? extra : {}) as Record<
    string,
    unknown
  >
  const options: Electron.OpenDialogOptions = {
    title: typeof title === 'string' ? title : 'Choose a folder',
    properties: ['openDirectory', 'createDirectory'],
    ...(typeof defaultPath === 'string' ? { defaultPath } : {}),
    ...(typeof message === 'string' ? { message } : {}),
    ...(typeof buttonLabel === 'string' ? { buttonLabel } : {}),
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

// Project folders in Finder. The core runs in a utility process, which has no
// `shell`, so main does these. It acts only on folders holding a project.json,
// and moves to the Trash only projects in the app's own library, so a page
// bug can't reveal or throw away other folders.
function projectFolder(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const dir = path.resolve(value)
  return existsSync(path.join(dir, PROJECT_FILE)) ? dir : null
}

ipcMain.handle('project:reveal', (_event, projectDir: unknown) => {
  const dir = projectFolder(projectDir)
  if (dir) shell.showItemInFolder(dir)
})

ipcMain.handle('project:trash', async (event, projectDir: unknown, name: unknown) => {
  const dir = projectFolder(projectDir)
  if (!dir || path.dirname(dir) !== path.join(app.getPath('userData'), PROJECT_LIBRARY_FOLDER)) return false
  const owner = BrowserWindow.fromWebContents(event.sender)
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: ['Move to Trash', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
    message: `Move “${typeof name === 'string' ? name : path.basename(dir)}” to the Trash?`,
    detail: 'Its outlines, thresholds and progress go with it. Your image files and the exports you made stay where they are.',
  }
  const { response } = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options)
  if (response !== 0) return false
  await shell.trashItem(dir)
  return true
})

// The window only ever shows the app's own page. Nothing in it opens windows
// or navigates, so any attempt is refused: a link in data the app displays,
// or a file dropped on the window (Chromium would open it in place of the app).
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
})

// Electron grants every permission (camera, location, notifications, …) by
// default. The page needs one: writing the clipboard ("Copy AI prompt").
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write'])

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (!quitting && BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('before-quit', () => {
  quitting = true
})

// The windows are closed by now, and each page sent its last saves as it
// closed (useProjectFile.ts). The core is asked to stop, which it does once
// those are written (coreProcess.ts), and only then the app quits. A core
// that takes too long (an export under way) is stopped as before.
app.on('will-quit', (event) => {
  const running = core
  if (!running) return
  event.preventDefault()
  const timeout = setTimeout(() => running.kill(), CORE_STOP_TIMEOUT_MS)
  running.once('exit', () => {
    clearTimeout(timeout)
    app.quit()
  })
  sendToCore({ type: 'shutdown' })
})

/**
 * Electron's default macOS menus, plus Settings… (⌘,) in the app menu, as
 * every Mac app has it. The page opens its Settings dialog when told.
 */
function setApplicationMenu() {
  // The model's licence (CC BY 4.0) asks for credit; the rest is in THIRD_PARTY_NOTICES.md.
  app.setAboutPanelOptions({
    credits: 'Auto-outline uses the vit_t_lm model from micro-sam by Anwai Archit and Constantin Pape (CC BY 4.0).',
  })
  const openSettings = () => window?.webContents.send('open-settings')
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: openSettings },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  )
}

// The page reports its theme whenever it applies one: the window behind it,
// the title bar and native dialogs follow, and the next launch starts in it.
ipcMain.on('appearance', (event, value: unknown) => {
  const report = readReport(value)
  if (!report) return
  nativeTheme.themeSource = report.theme
  BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(report.background)
  const next = applyReport(appearance, report)
  if (JSON.stringify(next) === JSON.stringify(appearance)) return
  appearance = next
  saveAppearance(appearanceFile(), appearance)
})

void app.whenReady().then(() => {
  // In development the Dock would show Electron's icon; the packaged app
  // takes resources/icon.icns from its bundle (electron-builder.yml).
  if (process.platform === 'darwin' && !app.isPackaged) {
    app.dock?.setIcon(path.join(app.getAppPath(), 'resources', 'icon.png'))
  }
  appearance = loadAppearance(appearanceFile())
  nativeTheme.themeSource = appearance.theme
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(ALLOWED_PERMISSIONS.has(permission)),
  )
  setApplicationMenu()
  startCore()
  createWindow()
})
