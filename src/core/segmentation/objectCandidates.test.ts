import { describe, expect, it } from 'vitest'
import type { Point } from '../annotations/types'
import {
  downsample,
  intersectionOverUnion,
  objectCandidates,
  otsuThreshold,
  growMask,
  outlineAgreement,
  type CoarseMask,
} from './objectCandidates'

type Disc = { x: number; y: number; radius: number; value: number }

/** A 16-bit plane: noisy background with discs painted on it (later discs on top). */
function plane(
  width: number,
  height: number,
  background: number | ((x: number, y: number) => number),
  discs: Disc[] = [],
): Uint16Array {
  let seed = 12345
  const noise = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return (seed / 2147483648 - 0.5) * 2000
  }
  const data = new Uint16Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = typeof background === 'number' ? background : background(x, y)
      for (const disc of discs) {
        if ((x + 0.5 - disc.x) ** 2 + (y + 0.5 - disc.y) ** 2 <= disc.radius ** 2) value = disc.value
      }
      data[y * width + x] = Math.max(0, Math.min(65535, Math.round(value + noise())))
    }
  }
  return data
}

describe('objectCandidates', () => {
  const options = { minArea: 500 }

  it('finds a dark disc on a bright background, with its box, depth and area', () => {
    const disc = { x: 150, y: 140, radius: 60, value: 15000 }
    const found = objectCandidates(plane(400, 300, 50000, [disc]), 400, 300, options)
    expect(found).toHaveLength(1)
    const [candidate] = found
    const [x0, y0, x1, y1] = candidate.bounds
    expect(x0).toBeGreaterThan(84)
    expect(x0).toBeLessThan(96)
    expect(x1).toBeGreaterThan(204)
    expect(x1).toBeLessThan(216)
    expect(y0).toBeGreaterThan(74)
    expect(y1).toBeLessThan(206)
    expect(Math.hypot(candidate.centre[0] - 150, candidate.centre[1] - 140)).toBeLessThan(5)
    expect(candidate.area / (Math.PI * 60 ** 2)).toBeCloseTo(1, 1)
  })

  it('finds a bright disc on a dark background the same way', () => {
    const disc = { x: 150, y: 140, radius: 60, value: 40000 }
    const [candidate, ...rest] = objectCandidates(plane(400, 300, 1000, [disc]), 400, 300, options)
    expect(rest).toEqual([])
    expect(Math.hypot(candidate.centre[0] - 150, candidate.centre[1] - 140)).toBeLessThan(5)
  })

  it("takes in a bright object's dim rim, where Otsu would keep only its core", () => {
    // A bright core inside a dimmer rim on a dark background: Otsu splits the
    // core from rim and background; the edge sits a quarter of the way up.
    const core = { x: 200, y: 150, radius: 40, value: 40000 }
    const rim = { x: 200, y: 150, radius: 60, value: 15000 }
    const [candidate] = objectCandidates(plane(400, 300, 1000, [rim, core]), 400, 300, options)
    // The core alone would be 0.44 of the rim's disc; the blur on the grid
    // keeps the edge a pixel or two inside the rim.
    expect(candidate.area / (Math.PI * 60 ** 2)).toBeGreaterThan(0.88)
    expect(candidate.area / (Math.PI * 60 ** 2)).toBeLessThan(1.05)
    // Its expected outline is the piece itself; a dark piece's is grown by the rim Otsu misses.
    expect(candidate.expected).toBe(candidate.mask)
    const [dark] = objectCandidates(plane(400, 300, 50000, [{ ...core, value: 15000 }]), 400, 300, options)
    const cells = (mask: CoarseMask) => mask.data.reduce((sum, value) => sum + value, 0)
    expect(cells(dark.expected)).toBeGreaterThan(cells(dark.mask))
  })

  it('finds a disc cut by the image edge and clicks well inside its visible part', () => {
    const disc = { x: 20, y: 150, radius: 80, value: 15000 }
    const [candidate] = objectCandidates(plane(400, 300, 50000, [disc]), 400, 300, options)
    expect(candidate.bounds[0]).toBe(0)
    // The deepest point of the visible half disc is (50, 150), 50 px from
    // both the image edge and the disc's edge; the chamfer distance on the
    // grid lands close to it.
    const [x, y] = candidate.centre
    const depth = Math.min(x, disc.radius - Math.hypot(x - disc.x, y - disc.y))
    expect(depth).toBeGreaterThan(42)
  })

  it('lists several pieces largest first and leaves out those under the minimum area', () => {
    const big = { x: 100, y: 100, radius: 50, value: 15000 }
    const small = { x: 300, y: 200, radius: 30, value: 15000 }
    const image = plane(400, 300, 50000, [big, small])
    const both = objectCandidates(image, 400, 300, options)
    expect(both.map((candidate) => Math.round(candidate.centre[0] / 100))).toEqual([1, 3])
    expect(objectCandidates(image, 400, 300, { minArea: Math.PI * 40 ** 2 })).toHaveLength(1)
  })

  it('fills holes, so a ring is one object', () => {
    const ring = [
      { x: 200, y: 150, radius: 70, value: 15000 },
      { x: 200, y: 150, radius: 40, value: 50000 },
    ]
    const [candidate, ...rest] = objectCandidates(plane(400, 300, 50000, ring), 400, 300, options)
    expect(rest).toEqual([])
    expect(candidate.area / (Math.PI * 70 ** 2)).toBeCloseTo(1, 1)
  })

  it('ignores a dark band along three edges (uneven light), not the object', () => {
    const banded = (_x: number, y: number) => (y < 20 ? 15000 : 50000)
    const found = objectCandidates(plane(400, 300, banded, [{ x: 200, y: 170, radius: 50, value: 15000 }]), 400, 300, options)
    expect(found).toHaveLength(1)
    expect(found[0].centre[1]).toBeGreaterThan(150)
  })

  it('finds nothing in a flat image', () => {
    expect(objectCandidates(new Uint16Array(64 * 64).fill(7), 64, 64, options)).toEqual([])
  })
})

describe('grid helpers', () => {
  it('averages squares, with partial squares at the edges', () => {
    const grid = downsample([1, 3, 5, 2, 4, 6, 7, 7, 7], 3, 3, 2)
    expect(grid.width).toBe(2)
    expect(grid.height).toBe(2)
    expect([...grid.data]).toEqual([2.5, 5.5, 7, 7])
  })

  it('splits two groups with Otsu', () => {
    const values = Float32Array.from([...Array(50).fill(10), ...Array(50).fill(200)])
    const threshold = otsuThreshold(values)
    expect(threshold).toBeGreaterThan(10)
    expect(threshold).toBeLessThanOrEqual(200)
    expect(Number.isNaN(otsuThreshold(Float32Array.from([3, 3, 3])))).toBe(true)
  })

  it('measures an outline against a coarse mask on its grid', () => {
    // A 4 × 4 grid of 10 px cells with the middle 2 × 2 cells set.
    const data = new Uint8Array(16)
    for (const index of [5, 6, 9, 10]) data[index] = 1
    const reference: CoarseMask = { data, width: 4, height: 4, scale: 10 }
    const square = (from: number, to: number): Point[] => [
      [from, from],
      [to, from],
      [to, to],
      [from, to],
    ]
    expect(outlineAgreement(square(10, 30), reference)).toBe(1)
    expect(outlineAgreement(square(0, 40), reference)).toBe(4 / 16)
    expect(intersectionOverUnion([0, 0], [0, 0])).toBe(0)
  })

  it('grows a mask by whole cells, diagonals included, without leaving the grid', () => {
    const cells = (rows: string[]): CoarseMask => ({
      data: Uint8Array.from(rows.join('').split('').map((cell) => (cell === '#' ? 1 : 0))),
      width: rows[0].length,
      height: rows.length,
      scale: 8,
    })
    const grown = growMask(cells(['......', '......', '...#..', '......', '#.....']), 1)
    expect(grown.scale).toBe(8)
    expect(grown.data).toEqual(cells(['......', '..###.', '..###.', '#####.', '##....']).data)
  })
})
