import { describe, expect, it } from 'vitest'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import { ImageCache } from './imageCache'
import { groupImages, neighbour, nextUnfinished, setDone } from './imageGroups'

const image = (name: string, sample: string): GroupedImage => ({
  id: name,
  name,
  fields: { sample },
  files: [],
  missing: [],
})

describe('image groups and navigation', () => {
  const images = [image('A1ROI1', 'A1'), image('A2ROI1', 'A2'), image('A1ROI2', 'A1')]

  it('groups by a field in order of first appearance', () => {
    const groups = groupImages(images, 'sample')
    expect(groups.map((group) => [group.key, group.images.map((each) => each.name)])).toEqual([
      ['A1', ['A1ROI1', 'A1ROI2']],
      ['A2', ['A2ROI1']],
    ])
    expect(groupImages(images, undefined)).toHaveLength(1)
  })

  it('steps through the flattened order and stops at the ends', () => {
    const order = groupImages(images, 'sample').flatMap((group) => group.images)
    expect(neighbour(order, 'A1ROI1', 1)?.name).toBe('A1ROI2')
    expect(neighbour(order, 'A2ROI1', 1)).toBeNull()
    expect(neighbour(order, null, 1)?.name).toBe('A1ROI1')
  })

  it('finds the next unfinished image, wrapping around', () => {
    const done = new Set(['A1ROI2'])
    const isDone = (candidate: GroupedImage) => done.has(candidate.name)
    expect(nextUnfinished(images, 'A1ROI1', isDone)?.name).toBe('A2ROI1')
    expect(nextUnfinished(images, 'A2ROI1', isDone)?.name).toBe('A1ROI1')
    done.add('A1ROI1')
    expect(nextUnfinished(images, 'A2ROI1', isDone)).toBeNull()
  })
})

describe('statuses', () => {
  it('marks images done and not done', () => {
    const done = setDone({}, 'A1ROI1', true)
    expect(done).toEqual({ A1ROI1: 'done' })
    expect(setDone(done, 'A1ROI1', false)).toEqual({})
    expect(setDone(done, 'B1ROI1', false)).toEqual(done)
  })
})

describe('image cache', () => {
  it('shares in-flight loads, evicts the least recently used and retries failures', async () => {
    const calls: string[] = []
    let fail = true
    const cache = new ImageCache(async (id) => {
      calls.push(id)
      if (id === 'bad' && fail) throw new Error('nope')
      return { id, width: 1, height: 1, pixelType: 'Uint8', channels: [] }
    }, 2)

    await Promise.all([cache.get('a'), cache.get('a')])
    await cache.get('b')
    await cache.get('a') // a is now the most recent; b is next to go
    await cache.get('c')
    await cache.get('a')
    await cache.get('b')
    expect(calls).toEqual(['a', 'b', 'c', 'b'])

    await expect(cache.get('bad')).rejects.toThrow('nope')
    fail = false
    await expect(cache.get('bad')).resolves.toMatchObject({ id: 'bad' })
  })
})
