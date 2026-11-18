import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import { AnnotationSessions } from './annotationSessions'

const square: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]

/** Sessions over a pretend core whose saves fail while `failing` is set. */
function setup() {
  const io = {
    failing: null as string | null,
    saves: [] as { imageId: string; objects: AnnotationObject[] }[],
    load: async (): Promise<AnnotationObject[]> => [],
    async save(imageId: string, objects: AnnotationObject[]) {
      io.saves.push({ imageId, objects })
      if (io.failing) throw new Error(io.failing)
    },
  }
  const saved: [string, number][] = []
  const unsaved: Record<string, string>[] = []
  const sessions = new AnnotationSessions(
    io,
    { onSaved: (imageId, objects) => saved.push([imageId, objects.length]), onUnsaved: (images) => unsaved.push(Object.fromEntries(images)) },
    5000,
  )
  const outline = async (imageId: string) => {
    const document = await sessions.open(imageId)
    document.setDraft(square, 'polygon')
    document.commitDraft('Object')
    await vi.advanceTimersByTimeAsync(0)
  }
  return { io, sessions, saved, unsaved, outline }
}

describe('annotation sessions', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('keeps one document per image', async () => {
    const { sessions } = setup()
    expect(await sessions.open('a')).toBe(await sessions.open('a'))
    expect(await sessions.open('a')).not.toBe(await sessions.open('b'))
  })

  it('saves committed changes at once, not drafts', async () => {
    const { io, sessions, saved, outline } = setup()
    const document = await sessions.open('a')
    document.setDraft(square, 'polygon')
    expect(io.saves).toEqual([])

    await outline('a')
    expect(io.saves.map((save) => [save.imageId, save.objects.length])).toEqual([['a', 1]])
    expect(saved).toEqual([['a', 1]])
  })

  it('saves a failed image again without another edit', async () => {
    const { io, saved, unsaved, outline } = setup()
    io.failing = 'disk full'
    await outline('a')
    expect(unsaved).toEqual([{ a: 'disk full' }])
    expect(saved).toEqual([])

    io.failing = null
    await vi.advanceTimersByTimeAsync(5000)
    expect(io.saves).toHaveLength(2)
    expect(io.saves[1].objects).toHaveLength(1)
    expect(saved).toEqual([['a', 1]])
    expect(unsaved.at(-1)).toEqual({})
  })

  it("keeps an image unsaved while another image's save succeeds", async () => {
    const { io, unsaved, outline } = setup()
    io.failing = 'disk full'
    await outline('a')
    io.save = async (imageId, objects) => {
      io.saves.push({ imageId, objects })
      if (imageId === 'a') throw new Error('disk full')
    }
    await outline('b')
    expect(unsaved.at(-1)).toEqual({ a: 'disk full' })
  })

  it('stops retrying once closed', async () => {
    const { io, sessions, outline } = setup()
    io.failing = 'disk full'
    await outline('a')
    sessions.close()
    await vi.advanceTimersByTimeAsync(60_000)
    // The failed save, then the one more try on close.
    expect(io.saves).toHaveLength(2)
  })
})
