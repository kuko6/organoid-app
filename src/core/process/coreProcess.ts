import path from 'node:path'
import { ProjectStore } from '../project/projectStore'
import { RecentProjects } from '../project/recents'
import type { CoreControlMessage, CoreRequest, CoreResponse } from '../protocol'
import { FolderAccess } from './folderAccess'
import { createHandlers } from './handlers'

// The core utility process: filesystem, image decoding and (later) model
// inference live here, off the main process's event loop. Electron starts it
// with utilityProcess.fork and hands it one MessagePort per renderer. This
// file is only bootstrap and transport; the methods live in handlers.ts.

const userDataArgument = process.argv.find((arg) => arg.startsWith('--user-data='))
const userData = userDataArgument?.slice('--user-data='.length) ?? process.cwd()

const recents = new RecentProjects(path.join(userData, 'recent-projects.json'))
const access = new FolderAccess(async () => (await recents.list()).map((entry) => entry.projectDir))
const handlers = createHandlers({ access, recents, projects: new ProjectStore() })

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
