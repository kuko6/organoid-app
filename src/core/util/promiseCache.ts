// A small least-recently-used cache of promises, shared by the core (decoded
// images, SAM embeddings) and the renderer (images received from the core).
// Node-free.

/**
 * Concurrent requests for one key share a single load, only the `capacity`
 * most recently used results stay in memory, and failed loads are dropped so
 * they can be retried.
 */
export class PromiseCache<T> {
  private readonly entries = new Map<string, Promise<T>>()

  constructor(private readonly capacity: number) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    let entry = this.entries.get(key)
    if (entry) {
      this.entries.delete(key) // Re-inserting marks it most recently used.
    } else {
      entry = load()
      const created = entry
      created.catch(() => {
        if (this.entries.get(key) === created) this.entries.delete(key)
      })
    }
    this.entries.set(key, entry)
    while (this.entries.size > this.capacity) {
      this.entries.delete(this.entries.keys().next().value!)
    }
    return entry
  }
}

/** A loader bound to a cache: what callers that only know keys need. */
export type CachedLoader<T> = {
  get(key: string): Promise<T>
  /** Starts loading in the background; errors surface on the next `get`. */
  prefetch(key: string): void
}

export function cachedLoader<T>(load: (key: string) => Promise<T>, capacity: number): CachedLoader<T> {
  const cache = new PromiseCache<T>(capacity)
  const get = (key: string) => cache.get(key, () => load(key))
  return {
    get,
    prefetch: (key) => {
      get(key).catch(() => {})
    },
  }
}
