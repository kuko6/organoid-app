import { describe, expect, it } from 'vitest'
import type { Point } from '../../core/annotations/types'
import { closesOutline, screenScale, thinStrokes, withoutLastStroke } from './freehandStrokes'

/** A square stroke of side `size` from (0, 0), ending `gap` short of its start. */
function square(size: number, gap: number): Point[] {
  return [
    [0, 0],
    [size, 0],
    [size, size],
    [0, size],
    [0, gap],
  ]
}

describe('screenScale', () => {
  it('measures CSS px per image px', () => {
    expect(
      screenScale(
        [
          [0, 0],
          [10, 0],
        ],
        [
          [100, 100],
          [100, 140],
        ],
        2,
      ),
    ).toBe(4)
  })

  it('refuses samples too close on screen to measure', () => {
    expect(
      screenScale(
        [
          [0, 0],
          [0.1, 0],
        ],
        [
          [0, 0],
          [1, 0],
        ],
        2,
      ),
    ).toBeNull()
  })
})

describe('closesOutline', () => {
  it('closes when the stroke comes back near its start', () => {
    // 12 CSS px at 2 px per image px is 6 image px.
    expect(closesOutline(square(100, 5), 2)).toBe(true)
    expect(closesOutline(square(100, 7), 2)).toBe(false)
  })

  it('judges the distance on screen, so zoom matters', () => {
    expect(closesOutline(square(100, 20), 0.5)).toBe(true)
    expect(closesOutline(square(100, 20), 4)).toBe(false)
  })

  it('does not close a stroke that never left its start', () => {
    expect(closesOutline(square(8, 1), 1)).toBe(false)
  })

  it('waits without a scale or enough points', () => {
    expect(closesOutline(square(100, 0), null)).toBe(false)
    expect(
      closesOutline(
        [
          [0, 0],
          [50, 0],
        ],
        1,
      ),
    ).toBe(false)
  })
})

describe('thinStrokes', () => {
  it('halves the points but keeps where strokes start and the last point', () => {
    const points: Point[] = Array.from({ length: 8 }, (_, index) => [index, 0])
    const { points: thinned, starts } = thinStrokes(points, [0, 3])
    expect(thinned.map(([x]) => x)).toEqual([0, 2, 3, 4, 6, 7])
    expect(starts).toEqual([0, 2])
  })
})

describe('withoutLastStroke', () => {
  it('takes back the last stroke', () => {
    const points: Point[] = [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]
    expect(withoutLastStroke(points, [0, 2])).toEqual({
      points: [
        [0, 0],
        [1, 0],
      ],
      starts: [0],
    })
    expect(withoutLastStroke(points.slice(0, 2), [0])).toEqual({ points: [], starts: [] })
  })
})
