/** How long after a failed save it is tried again (ms), unless a change sends it sooner. */
export const SAVE_RETRY_MS = 5000

/**
 * Keeps things saved that are known by key (an image's outlines, a part of
 * the project file). `changed(key)` asks for a save; `save(key)` reads the
 * key's value when it is sent, so one save covers every change before it.
 *
 * A key is saved only once its newest save has succeeded. One whose newest
 * save failed is reported with the reason and sent again: after
 * `retryDelay`, or sooner with the next change of any key or a flush.
 */
export class SaveQueue<K> {
  /** Changed, or failed, and not sent since. */
  private readonly waiting = new Set<K>()
  /** Each key's newest unanswered save. Answers to older ones decide nothing. */
  private readonly newest = new Map<K, number>()
  private readonly failed = new Map<K, string>()
  private sent = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private closed = false

  /**
   * `onUnsaved`: called with the keys that aren't saved and why, whenever
   * that changes. `delay`: rapid changes are saved together once they pause
   * this long (ms); 0 saves every change at once.
   */
  constructor(
    private readonly save: (key: K) => Promise<unknown>,
    private readonly onUnsaved: (failed: ReadonlyMap<K, string>) => void,
    private readonly timing: { delay: number; retryDelay: number },
  ) {}

  changed(key: K): void {
    this.waiting.add(key)
    if (this.closed || this.timing.delay === 0) this.flush()
    else this.flushIn(this.timing.delay)
  }

  /** Sends everything that waits now, failed saves included. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    const keys = [...this.waiting]
    this.waiting.clear()
    for (const key of keys) this.send(key)
  }

  /**
   * Sends what waits one last time and stops trying again: for when the
   * owner goes away, and a later retry would save a value nobody shows.
   */
  close(): void {
    this.closed = true
    this.flush()
  }

  private flushIn(ms: number): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), ms)
  }

  private send(key: K): void {
    const id = ++this.sent
    this.newest.set(key, id)
    this.save(key).then(
      () => this.settle(key, id, null),
      (cause: unknown) => this.settle(key, id, cause instanceof Error ? cause.message : String(cause)),
    )
  }

  private settle(key: K, id: number, error: string | null): void {
    // Saves of one key are written in the order sent, so a newer one decides.
    if (this.newest.get(key) !== id) return
    this.newest.delete(key)
    const before = this.failed.get(key) ?? null
    if (error === null) {
      this.failed.delete(key)
    } else {
      this.failed.set(key, error)
      this.waiting.add(key)
      // A save already on its way out (after a change) takes this one along.
      if (!this.closed && this.timer === null) this.flushIn(this.timing.retryDelay)
    }
    if (error !== before) this.onUnsaved(new Map(this.failed))
  }
}
