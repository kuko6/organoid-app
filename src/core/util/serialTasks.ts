/**
 * Runs the tasks of one key (a file's writes) one after another, in the
 * order asked, so an older state never lands after a newer one. A failed
 * task is reported to its own caller; the ones after it still run.
 */
export class SerialTasks {
  private readonly last = new Map<string, Promise<unknown>>()

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const next = (this.last.get(key) ?? Promise.resolve()).catch(() => {}).then(task)
    this.last.set(key, next)
    return next
  }

  /** Resolves once the tasks asked for under `key` so far are over, failed or not: for a read that must see them. */
  async settled(key: string): Promise<void> {
    await this.last.get(key)?.catch(() => {})
  }
}
