import path from 'node:path'
import { PROJECT_LIBRARY_FOLDER } from '../project/constants'
import { ProjectLibrary } from '../project/projectLibrary'
import { ProjectStore } from '../project/projectStore'
import { RecentProjects } from '../project/recents'
import type { CoreControlMessage, CoreRequest, CoreResponse } from '../protocol'
import { Segmenter } from '../segmentation/segmenter'
import { TemplateLibrary } from '../settings/templateLibrary'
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
    const handler = handlers[request.method] as ((params: unknown) => Promise<unknown>) | undefined
    if (!handler) throw new Error(`Unknown method ${String(request.method)}`)
    return { id: request.id, ok: true, result: await handler(request.params) }
  } catch (error) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

process.parentPort.on('message', (event) => {
  const message = event.data as CoreControlMessage
  if (message.type === 'grant') {
    access.grant(message.path)
  } else if (message.type === 'connect') {
    const [port] = event.ports
    port.on('message', async ({ data }) => port.postMessage(await handle(data as CoreRequest)))
    port.start()
  }
})
