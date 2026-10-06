import type { LoadedImage } from '../../core/images/types'

/**
 * Decoded images by id. Concurrent requests for one image share a single
 * load, and only the most recently used few stay in memory (the current
 * image plus prefetched neighbours: about 30 MB each for four 2k 16-bit
 * channels). Failed loads are dropped so they can be retried.
 */
export class ImageCache {
  private readonly entries = new Map<string, Promise<LoadedImage>>()

  constructor(
    private readonly load: (id: string) => Promise<LoadedImage>,
    private readonly capacity = 3,
  ) {}

  get(id: string): Promise<LoadedImage> {
    let entry = this.entries.get(id)
    if (entry) {
      this.entries.delete(id) // Re-inserting marks it most recently used.
    } else {
      entry = this.load(id)
      entry.catch(() => {
        if (this.entries.get(id) === entry) this.entries.delete(id)
      })
    }
    this.entries.set(id, entry)
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value!
      this.entries.delete(oldest)
    }
    return entry
  }

  /** Starts loading in the background; errors surface when the image is opened. */
  prefetch(id: string): void {
    this.get(id).catch(() => {})
  }
}
