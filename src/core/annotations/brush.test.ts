import { describe, expect, it } from 'vitest'
import { brushStep, brushTarget, finishBrushed, sweptDisc } from './brush'
import { pointInPolygon, polygonArea } from './geometry'
import type { Point } from './types'

const square: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
]
const has = (ring: Point[], [x, y]: Point) => ring.some((point) => point[0] === x && point[1] === y)

describe('sweptDisc', () => {
  it('is a disc standing still and a capsule when moving', () => {
    const disc = sweptDisc([5, 5], [5, 5], 10)
    expect(disc).toHaveLength(24)
    expect(polygonArea(disc) / (Math.PI * 100)).toBeGreaterThan(0.98)
    expect(polygonArea(disc)).toBeLessThan(Math.PI * 100)

    const capsule = sweptDisc([0, 0], [30, 40], 10)
    expect(polygonArea(capsule) / (Math.PI * 100 + 20 * 50)).toBeCloseTo(1, 1)
    // Both ends and the stretch between them are covered, whatever the heading.
    for (const point of [[0, 0], [30, 40], [15, 20], [-5, -7], [35, 47]] as Point[]) {
      expect(pointInPolygon(point, capsule)).toBe(true)
    }
    expect(pointInPolygon([-9, -9], capsule)).toBe(false)
  })
})

describe('brushTarget', () => {
  const left = { id: 'left', points: square }
  const right = { id: 'right', points: square.map(([x, y]): Point => [x + 150, y]) }

  it('adds to the outline a stroke starts inside', () => {
    expect(brushTarget([50, 50], [left, right])).toEqual({ shape: left, mode: 'add' })
    expect(brushTarget([200, 50], [left, right])).toEqual({ shape: right, mode: 'add' })
  })

  it('takes away from the outline whose edge is nearest', () => {
    expect(brushTarget([120, 50], [left, right])).toEqual({ shape: left, mode: 'remove' })
    expect(brushTarget([130, 50], [left, right])).toEqual({ shape: right, mode: 'remove' })
    expect(brushTarget([400, 300], [left, right])).toEqual({ shape: right, mode: 'remove' })
  })

  it('prefers the first of two outlines it is inside, and needs an outline', () => {
    const draft = { id: 'draft', points: square.map(([x, y]): Point => [x + 50, y]) }
    expect(brushTarget([75, 50], [draft, left])?.shape).toBe(draft)
    expect(brushTarget([75, 50], [])).toBeNull()
  })
})

describe('brushStep', () => {
  it('pushes the edge out where the disc sweeps past it', () => {
    const grown = brushStep(square, [80, 50], [120, 50], 10, 'add', null)
    expect(pointInPolygon([125, 50], grown)).toBe(true)
    expect(pointInPolygon([125, 65], grown)).toBe(false)
    // What stuck out: a 20 px wide strip and the half disc at its end.
    expect(polygonArea(grown) - 10000).toBeCloseTo(20 * 20 + (Math.PI * 100) / 2, -1)
    // The rest of the outline keeps its own corners.
    for (const corner of square) expect(has(grown, corner)).toBe(true)
  })

  it('pushes the edge in from outside', () => {
    const cut = brushStep(square, [120, 50], [80, 50], 10, 'remove', null)
    expect(pointInPolygon([85, 50], cut)).toBe(false)
    expect(pointInPolygon([85, 65], cut)).toBe(true)
    expect(10000 - polygonArea(cut)).toBeCloseTo(20 * 20 + (Math.PI * 100) / 2, -1)
    for (const corner of square) expect(has(cut, corner)).toBe(true)
  })

  it('returns the same ring when the disc changes nothing', () => {
    expect(brushStep(square, [50, 50], [60, 50], 10, 'add', null)).toBe(square)
    expect(brushStep(square, [150, 50], [150, 80], 10, 'remove', null)).toBe(square)
    expect(brushStep(square, [50, 50], [60, 50], 0, 'add', null)).toBe(square)
  })

  it('keeps the larger part when a stroke cuts the outline in two', () => {
    const cut = brushStep(square, [30, -20], [30, 120], 5, 'remove', null)
    expect(polygonArea(cut)).toBeCloseTo(65 * 100, 0)
    expect(pointInPolygon([70, 50], cut)).toBe(true)
    expect(pointInPolygon([10, 50], cut)).toBe(false)
  })

  it('never erases the outline', () => {
    expect(brushStep(square, [150, 50], [50, 50], 200, 'remove', null)).toBe(square)
  })

  it('fills a gap it closes, since an object has one ring', () => {
    // A square with a slot open at the top.
    const slotted: Point[] = [[0, 0], [40, 0], [40, 60], [60, 60], [60, 0], [100, 0], [100, 100], [0, 100]]
    const closed = brushStep(slotted, [30, 10], [70, 10], 8, 'add', null)
    expect(pointInPolygon([50, 40], closed)).toBe(true)
    // All but the 2 px of the slot above the disc.
    expect(polygonArea(closed)).toBeGreaterThan(9900)
  })

  it('stays on the image', () => {
    const image = { width: 150, height: 200 }
    const grown = brushStep(square, [90, 50], [180, 50], 10, 'add', image)
    expect(Math.max(...grown.map(([x]) => x))).toBe(150)
    expect(polygonArea(grown)).toBeCloseTo(10000 + 50 * 20, 0)
    // Without an image nothing holds it back.
    expect(Math.max(...brushStep(square, [90, 50], [180, 50], 10, 'add', null).map(([x]) => x))).toBeCloseTo(190)
    // The outline already ends at the border: brushing past it adds nothing.
    expect(brushStep(square, [10, 50], [-30, 50], 10, 'add', { width: 100, height: 100 })).toBe(square)
  })
})

describe('a whole stroke', () => {
  /** Brushes along `path` in small steps, as pointer moves arrive. */
  function stroke(ring: Point[], path: Point[], radius: number, mode: 'add' | 'remove') {
    let working = ring
    for (let index = 1; index < path.length; index++) {
      const [from, to] = [path[index - 1], path[index]]
      const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (radius * 0.15))
      for (let step = 0; step < steps; step++) {
        const at = (t: number): Point => [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])]
        working = brushStep(working, at(step / steps), at((step + 1) / steps), radius, mode, null)
      }
    }
    return working
  }

  it('is kept with few vertices and the area it was drawn with', () => {
    // Down the right edge, bending into the outline halfway.
    const swept = stroke(square, [[112, -20], [100, 50], [112, 120]], 10, 'remove')
    expect(swept.length).toBeGreaterThan(20)
    const finished = finishBrushed(swept, 10)!
    expect(finished.length).toBeLessThan(swept.length / 2)
    expect(polygonArea(finished) / polygonArea(swept)).toBeCloseTo(1, 2)
    expect(pointInPolygon([92, 50], finished)).toBe(false)
    expect(pointInPolygon([88, 50], finished)).toBe(true)
    // The far side was not touched.
    expect(has(finished, [0, 0])).toBe(true)
    expect(has(finished, [0, 100])).toBe(true)
  })

  it('rounds a bump onto the outline', () => {
    const bumped = finishBrushed(stroke(square, [[90, 50], [110, 50], [110, 70]], 12, 'add'), 12)!
    expect(pointInPolygon([118, 72], bumped)).toBe(true)
    expect(bumped.length).toBeLessThan(60)
    expect(polygonArea(bumped)).toBeGreaterThan(10000)
  })
})
