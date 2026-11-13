import path from 'node:path'
import { ZodError } from 'zod'
import { PROJECT_LIBRARY_FOLDER } from '../project/constants'
import { ProjectLibrary } from '../project/projectLibrary'
import { ProjectStore } from '../project/projectStore'
import { RecentProjects } from '../project/recents'
import { CoreParams, type CoreControlMessage, type CoreRequest, type CoreResponse } from '../protocol'
import { Segmenter } from '../segmentation/segmenter'
import { TemplateLibrary } from '../settings/templateLibrary'
import { issueLines } from '../util/zodIssues'
import { FolderAccess } from './folderAccess'
import { createHandlers } from './handlers'

// The core utility process: filesystem, image decoding and model inference
// live here, off the main process's event loop. Electron starts it
// with utilityProcess.fork and hands it one MessagePort per renderer. This
// file is only bootstrap and transport; the methods live in handlers.ts.

/** A `--name=value` argument from electron/main.ts. */
function argument(name: string, fallback: string): string {
  const prefix = `--${name}=`
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) ?? fallback
}

const userData = argument('user-data', process.cwd())
const modelsDir = argument('models-dir', path.join(process.cwd(), 'models'))

const library = new ProjectLibrary(path.join(userData, PROJECT_LIBRARY_FOLDER))
const recents = new RecentProjects(path.join(userData, 'recent-projects.json'), (dir) => library.contains(dir))
// The library is the app's own; other projects are readable once opened (the recent list).
const access = new FolderAccess(async () => [library.dir, ...(await recents.list()).map((entry) => entry.projectDir)])
// Model packages live in <modelsDir>/<settings.segmentation.model>/.
const segmenter = new Segmenter(modelsDir)
const templates = new TemplateLibrary(path.join(userData, 'templates'))
const handlers = createHandlers({ access, library, recents, segmenter, templates, projects: new ProjectStore() })

async function handle(request: CoreRequest): Promise<CoreResponse> {
  try {
    if (!Object.hasOwn(handlers, request.method)) throw new Error(`Unknown method ${String(request.method)}`)
    const handler = handlers[request.method] as (params: unknown) => Promise<unknown>
    // The page is not trusted to send what the types say: a handler only sees checked params.
    const params = CoreParams[request.method].parse(request.params)
    return { id: request.id, ok: true, result: await handler(params) }
  } catch (error) {
    // A zod error's own message is its issues as JSON, which the page shows as is.
    const message =
      error instanceof ZodError
        ? `The ${request.method} request is not valid: ${issueLines(error, 'request').join('; ')}`
        : error instanceof Error
          ? error.message
          : String(error)
    return { id: request.id, ok: false, error: message }
  }
}

// Quitting: main asks the core to stop instead of killing it, and the process
// ends once every page is gone and what the pages asked for is done. A port
// closes only after its messages have arrived, so a save sent as the window
// closed is still written.
const ports = new Set<Electron.MessagePortMain>()
let handling = 0
let stopping = false

function exitWhenDone() {
  if (stopping && ports.size === 0 && handling === 0) process.exit(0)
}

process.parentPort.on('message', (event) => {
  const message = event.data as CoreControlMessage
  if (message.type === 'grant') {
    access.grant(message.path)
  } else if (message.type === 'connect') {
    const [port] = event.ports
    ports.add(port)
    port.on('message', async ({ data }) => {
      handling++
      const response = await handle(data as CoreRequest)
      handling--
      port.postMessage(response)
      exitWhenDone()
    })
    port.on('close', () => {
      ports.delete(port)
      exitWhenDone()
    })
    port.start()
  } else if (message.type === 'shutdown') {
    stopping = true
    exitWhenDone()
  }
})
