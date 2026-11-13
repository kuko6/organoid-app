import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SaveQueue } from './saveQueue'

/** A save that waits to be answered by the test. */
type Sent = { key: string; succeed: () => void; fail: (reason: string) => void }

function setup(delay = 0) {
  const sent: Sent[] = []
  const unsaved: Record<string, string>[] = []
  const queue = new SaveQueue<string>(
    (key) => new Promise<void>((resolve, reject) => sent.push({ key, succeed: resolve, fail: (reason) => reject(new Error(reason)) })),
    (failed) => unsaved.push(Object.fromEntries(failed)),
    { delay, retryDelay: 5000 },
  )
  return { queue, sent, unsaved, keys: () => sent.map((save) => save.key) }
}

/** Lets answered saves reach the queue. */
const answered = () => vi.advanceTimersByTimeAsync(0)

describe('save queue', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('saves a change at once without a delay', () => {
    const { queue, keys } = setup()
    queue.changed('a')
    queue.changed('a')
    expect(keys()).toEqual(['a', 'a'])
  })

  it('saves rapid changes together once they pause', () => {
    const { queue, keys } = setup(400)
    queue.changed('a')
    vi.advanceTimersByTime(300)
    queue.changed('b')
    queue.changed('a')
    vi.advanceTimersByTime(399)
    expect(keys()).toEqual([])
    vi.advanceTimersByTime(1)
    expect(keys()).toEqual(['a', 'b'])
  })

  it('reports a failed save and tries it again until it succeeds', async () => {
    const { queue, sent, unsaved, keys } = setup()
    queue.changed('a')
    sent[0].fail('disk full')
    await answered()
    expect(unsaved).toEqual([{ a: 'disk full' }])

    await vi.advanceTimersByTimeAsync(5000)
    expect(keys()).toEqual(['a', 'a'])
    sent[1].fail('disk full')
    await vi.advanceTimersByTimeAsync(5000)
    expect(keys()).toEqual(['a', 'a', 'a'])
    // The same problem is not reported twice.
    expect(unsaved).toHaveLength(1)

    sent[2].succeed()
    await vi.advanceTimersByTimeAsync(5000)
    expect(unsaved).toEqual([{ a: 'disk full' }, {}])
    expect(keys()).toHaveLength(3)
  })

  it("keeps a key unsaved when another key's save succeeds", async () => {
    const { queue, sent, unsaved, keys } = setup()
    queue.changed('a')
    sent[0].fail('disk full')
    await answered()

    // The change of b takes the failed a along.
    queue.changed('b')
    expect(keys()).toEqual(['a', 'a', 'b'])
    sent[2].succeed()
    sent[1].fail('still full')
    await answered()
    expect(unsaved.at(-1)).toEqual({ a: 'still full' })
  })

  it('lets the newest save of a key decide', async () => {
    const { queue, sent, unsaved, keys } = setup()
    queue.changed('a')
    queue.changed('a')
    sent[0].fail('disk full')
    sent[1].succeed()
    await vi.advanceTimersByTimeAsync(5000)
    expect(unsaved).toEqual([])
    expect(keys()).toHaveLength(2)

    queue.changed('a')
    queue.changed('a')
    sent[2].succeed()
    sent[3].fail('disk full')
    await answered()
    expect(unsaved).toEqual([{ a: 'disk full' }])
  })

  it('flushes what waits, and on close stops trying again', async () => {
    const { queue, sent, keys } = setup(400)
    queue.changed('a')
    queue.flush()
    expect(keys()).toEqual(['a'])
    sent[0].fail('disk full')
    await answered()

    queue.close()
    expect(keys()).toEqual(['a', 'a'])
    sent[1].fail('disk full')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(keys()).toHaveLength(2)
  })
})
