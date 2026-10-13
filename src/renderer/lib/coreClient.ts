import type { CoreMethod, CoreMethods, CoreResponse } from '../../core/protocol'

// Typed request/response over the MessagePort that main hands to every page
// load (forwarded by the preload). Requests made before the port arrives wait
// for it. If the core process stops, every call fails from then on, and
// `coreStatus` tells the UI to offer a reload (which starts a new core).

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }

const pending = new Map<number, Pending>()
let nextId = 1

const port: Promise<MessagePort> = new Promise((resolve) => {
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data !== 'organoid:core-port') return
    const [received] = event.ports
    if (!received) return
    received.onmessage = ({ data }: MessageEvent<CoreResponse>) => {
      const request = pending.get(data.id)
      if (!request) return
      pending.delete(data.id)
      if (data.ok) request.resolve(data.result)
      else request.reject(new Error(data.error))
    }
    received.start()
    resolve(received)
  })
})

let stopped: Error | null = null
const stopListeners = new Set<() => void>()

window.organoid.onCoreExited(() => {
  stopped = new Error("The app's background process stopped. Reload the app to continue.")
  for (const request of pending.values()) request.reject(stopped)
  pending.clear()
  for (const listener of stopListeners) listener()
})

/** Whether the core has stopped, shaped for useSyncExternalStore. */
export const coreStatus = {
  subscribe(listener: () => void): () => void {
    stopListeners.add(listener)
    return () => stopListeners.delete(listener)
  },
  stopped: (): boolean => stopped !== null,
}

export async function callCore<M extends CoreMethod>(
  method: M,
  params: CoreMethods[M]['params'],
): Promise<CoreMethods[M]['result']> {
  const target = await port
  if (stopped) throw stopped
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
    target.postMessage({ id, method, params })
  })
}

export function chooseFolder(title: string, defaultPath?: string): Promise<string | null> {
  return window.organoid.chooseFolder(title, defaultPath)
}

export function chooseFile(title: string): Promise<string | null> {
  return window.organoid.chooseFile(title)
}

export function chooseSaveFile(title: string, defaultName?: string): Promise<string | null> {
  return window.organoid.chooseSaveFile(title, defaultName)
}

export function joinPath(...parts: string[]): string {
  return parts.join('/').replace(/\/{2,}/g, '/')
}

export function baseName(path: string): string {
  return path.replace(/\/+$/, '').split('/').pop() ?? path
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
