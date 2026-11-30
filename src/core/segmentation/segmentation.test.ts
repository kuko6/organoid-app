import { describe, expect, it } from 'vitest'
import { pointInPolygon, polygonArea } from '../annotations/geometry'
import { rasterise as rasteriseRings } from '../annotations/raster'
import type { Point } from '../annotations/types'
import { fillHoles, gaussianBlur, maskToOutline, selectComponent, traceIsolines, type BinaryMask } from './maskOutline'
import { growMask } from './objectCandidates'
import {
  candidateOrder,
  chooseMask,
  decoderPoints,
  maskCell,
  overlapOrder,
  roundHalfEven,
  unmetPoints,
  validatePrompts,
} from './samPrompts'

function mask(rows: string[]): BinaryMask {
  const height = rows.length
  const width = rows[0].length
  const data = new Uint8Array(width * height)
  rows.forEach((row, y) => [...row].forEach((cell, x) => (data[y * width + x] = cell === '#' ? 1 : 0)))
  return { data, width, height }
}

/** The single traced ring of an unsmoothed crop. */
function trace(piece: NonNullable<ReturnType<typeof selectComponent>>): Point[] {
  const rings = traceIsolines({ ...piece, data: Float32Array.from(piece.data) })
  expect(rings).toHaveLength(1)
  return rings[0]
}

/** Pixels whose centre (viewer coordinates: x + 0.5) lies inside the ring. */
function rasterise(ring: Point[], width: number, height: number): string[] {
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => (pointInPolygon([x + 0.5, y + 0.5], ring) ? '#' : '.')).join(''),
  )
}

describe('SAM prompts', () => {
  it('rounds halves to even like Python', () => {
    expect([0.5, 1.5, 2.5, -0.5, 2.4, 2.6].map(roundHalfEven)).toEqual([0, 2, 2, 0, 2, 3])
  })

  it('sizes a mask pixel by the longest side, never under an image pixel', () => {
    expect(maskCell({ width: 1960, height: 1960 })).toBeCloseTo(7.66, 2)
    expect(maskCell({ width: 2048, height: 512 })).toBe(8)
    expect(maskCell({ width: 512, height: 400 })).toBe(2)
    expect(maskCell({ width: 200, height: 120 })).toBe(1)
  })

  it('pads point prompts, adds box corners, and shifts to pixel centres', () => {
    const original = { width: 2000, height: 1000 }
    const input = { width: 1024, height: 512 }
    const points = decoderPoints({ points: [{ x: 100.5, y: 50.5, positive: true }], box: null }, original, input)
    expect([...points.labels]).toEqual([1, -1])
    expect([...points.coords]).toEqual([Math.fround(100 * 0.512), Math.fround(50 * 0.512), 0, 0])

    const boxed = decoderPoints(
      { points: [{ x: 10.5, y: 10.5, positive: false }], box: [300.5, 200.5, 100.5, 20.5] },
      original,
      input,
    )
    expect([...boxed.labels]).toEqual([0, 2, 3])
    expect([...boxed.coords].slice(2)).toEqual([100, 20, 300, 200].map((value) => Math.fround(value * 0.512)))
  })

  it('orders candidates like SAM: multimask for one click, the single mask for more', () => {
    const scores = Float32Array.from([0.99, 0.5, 0.8, 0.9])
    const tokens = { multimask: [1, 2, 3], single: 0 }
    expect(candidateOrder(2, scores, tokens)).toEqual([3, 2, 1, 0]) // one click + padding
    expect(candidateOrder(3, scores, tokens)).toEqual([0, 3, 2, 1]) // two clicks + padding, or click + box
  })

  it('orders masks by how well they cover a located piece, for prompts made without clicks', () => {
    // Four 4×4 masks: the centre 2×2 (a core), the centre plus one row (the
    // whole object), everything, and nothing.
    const plane = (rows: string[]) => [...rows.join('')].map((cell) => (cell === '#' ? 1 : -1))
    const masks = Float32Array.from([
      ...plane(['....', '.##.', '.##.', '....']),
      ...plane(['....', '.##.', '.##.', '.##.']),
      ...plane(['####', '####', '####', '####']),
      ...plane(['....', '....', '....', '....']),
    ])
    // The located piece on a 2×2 grid of 2 px cells, sampled at pixels (1, 1),
    // (3, 1), (1, 3) and (3, 3): the object covers the left column of cells.
    const reference = { data: Uint8Array.from([1, 0, 1, 0]), width: 2, height: 2, scale: 2 }
    const options = { threshold: 0, width: 4, height: 4 }
    expect(overlapOrder(masks, [0, 1, 2, 3], { ...options, references: [reference] })).toEqual([1, 0, 2, 3])
    // Shapes from several channels count by their mean; one shape twice is that shape.
    expect(overlapOrder(masks, [0, 1, 2, 3], { ...options, references: [reference, reference] })).toEqual([1, 0, 2, 3])
  })

  it('takes the mask with the rim a located piece misses once the piece is grown by it, not a spill', () => {
    // An 8 × 8 image of 1 px cells: the piece is the middle 2 × 2, the object
    // (with its rim) the middle 4 × 4. Token 0 hugs the piece, token 1 is the
    // object, token 2 spills to the middle 6 × 6.
    const square = (from: number, to: number) =>
      Array.from({ length: 64 }, (_, index) => {
        const [x, y] = [index % 8, Math.floor(index / 8)]
        return x >= from && x < to && y >= from && y < to ? 1 : -1
      })
    const masks = Float32Array.from([...square(3, 5), ...square(2, 6), ...square(1, 7)])
    const piece = { data: Uint8Array.from(square(3, 5).map((value) => (value > 0 ? 1 : 0))), width: 8, height: 8, scale: 1 }
    const options = { threshold: 0, width: 8, height: 8 }
    expect(overlapOrder(masks, [0, 1, 2], { ...options, references: [piece] })[0]).toBe(0)
    expect(overlapOrder(masks, [0, 1, 2], { ...options, references: [growMask(piece, 1)] })[0]).toBe(1)
  })

  it('takes the first candidate agreeing with every point, else the closest', () => {
    // Four 2×2 masks, one per decoder token.
    const masks = Float32Array.from([
      -1, -1, -1, -1, // token 0: nothing
      1, -1, -1, -1, // token 1: top-left only
      1, 1, -1, -1, // token 2: top row
      1, 1, 1, 1, // token 3: everything
    ])
    const options = { threshold: 0, width: 2, height: 2 }
    const inside = { x: 0.5, y: 0.5, positive: true }
    const outsideBottom = { x: 0.5, y: 1.5, positive: false }
    expect(chooseMask(masks, [3, 2, 1], { ...options, points: [inside] })).toEqual({ token: 3, disagreements: 0 })
    expect(chooseMask(masks, [3, 2, 1], { ...options, points: [inside, outsideBottom] })).toEqual({ token: 2, disagreements: 0 })
    // Nothing honours a positive click on the top-right *and* a negative one
    // there: the closest candidates (1 and 2) each ignore one point, and the
    // tie goes to the earlier one in SAM's order.
    const contradiction = [inside, { x: 1.5, y: 0.5, positive: true }, { x: 1.5, y: 0.5, positive: false }]
    expect(chooseMask(masks, [0, 1, 2, 3], { ...options, points: contradiction })).toEqual({ token: 1, disagreements: 1 })
  })

  it('counts the clicks an outline leaves out or swallows, forgiving ones on its edge', () => {
    const outline: Point[] = [
      [10, 10],
      [30, 10],
      [30, 30],
      [10, 30],
    ]
    const click = (x: number, y: number, positive: boolean) => ({ x, y, positive })
    expect(unmetPoints([click(20, 20, true), click(40, 20, false)], outline)).toEqual({ positive: 0, negative: 0 })
    expect(unmetPoints([click(40, 20, true), click(50, 50, true), click(20, 20, false)], outline)).toEqual({
      positive: 2,
      negative: 1,
    })
    // Within two pixels of the edge the outline's own rounding decides the side.
    expect(unmetPoints([click(31.5, 20, true), click(28.5, 20, false)], outline)).toEqual({ positive: 0, negative: 0 })
    expect(unmetPoints([click(33, 20, true), click(27, 20, false)], outline)).toEqual({ positive: 1, negative: 1 })
  })

  it('rejects points off the image and empty prompts', () => {
    const size = { width: 10, height: 10 }
    expect(() => validatePrompts({ points: [{ x: 10, y: 5, positive: true }], box: null }, size)).toThrow(/on the image/)
    expect(() => validatePrompts({ points: [], box: null }, size)).toThrow(/point or a box/)
    expect(() => validatePrompts({ points: [], box: [0, 0, 5, 5] }, size)).not.toThrow()
  })
})

describe('mask outlines', () => {
  it('traces a boundary that re-rasterises to the same pixels', () => {
    const rows = ['.......', '..###..', '.#####.', '.##.##.', '.#####.', '...#...', '.......']
    const piece = selectComponent(mask(rows), [])!
    const holeFilled = ['.......', '..###..', '.#####.', '.#####.', '.#####.', '...#...', '.......']
    fillHoles(piece)
    const ring = trace(piece)
    expect(rasterise(ring, 7, 7)).toEqual(holeFilled)
    // Halfway between pixel centres, as skimage's find_contours places it.
    expect(ring.every(([x, y]) => (x * 2) % 1 === 0 && (y * 2) % 1 === 0)).toBe(true)
  })

  it('keeps the piece under the seed, else the largest piece', () => {
    const rows = ['##.....', '##.....', '.......', '...####', '...####', '...####']
    const seeded = selectComponent(mask(rows), [[0.5, 0.5]])!
    expect([seeded.x0, seeded.y0, seeded.width, seeded.height]).toEqual([-1, -1, 4, 4])
    const largest = selectComponent(mask(rows), [[6.5, 0.5]])! // seed on background
    expect([largest.x0, largest.y0]).toEqual([2, 2])
  })

  it('separates pieces that only touch diagonally (4-connectivity)', () => {
    const rows = ['##..', '##..', '..##', '..##']
    const piece = selectComponent(mask(rows), [[3.5, 3.5]])!
    expect(rasterise(trace(piece), 4, 4)).toEqual(['....', '....', '..##', '..##'])
  })

  it('returns a simplified outline in viewer coordinates', () => {
    const size = 60
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - 30) ** 2 + (y - 30) ** 2 <= 400) data[y * size + x] = 1
    const outline = maskToOutline({ data, width: size, height: size }, [[30.5, 30.5]], { smoothing: 0 })!
    expect(outline.length).toBeLessThanOrEqual(160)
    // About π·20² pixels; the outline runs through their boundary.
    expect(Math.abs(polygonArea(outline) - Math.PI * 400) / (Math.PI * 400)).toBeLessThan(0.05)
    expect(maskToOutline({ data: new Uint8Array(4), width: 2, height: 2 }, [])).toBeNull()
  })

  it('encloses as many px² as the mask has pixels, smoothed or not, small or large', () => {
    for (const radius of [6, 10, 20]) {
      const size = 2 * radius + 20
      const centre = size / 2
      const data = new Uint8Array(size * size)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - centre) ** 2 + (y - centre) ** 2 <= radius ** 2) data[y * size + x] = 1
      const pixels = data.reduce((sum, value) => sum + value, 0)
      for (const smoothing of [0, 2]) {
        const outline = maskToOutline({ data, width: size, height: size }, [[centre + 0.5, centre + 0.5]], { smoothing })!
        expect(Math.abs(polygonArea(outline) - pixels) / pixels).toBeLessThan(0.005)
      }
    }
  })

  it('stays on the image where the mask touches its edges, keeping the area', () => {
    // A disc cut off by the top and left sides, corner included.
    const size = 60
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - 4) ** 2 + (y - 6) ** 2 <= 20 ** 2) data[y * size + x] = 1
    const pixels = data.reduce((sum, value) => sum + value, 0)
    for (const smoothing of [0, 2]) {
      const outline = maskToOutline({ data, width: size, height: size }, [[10.5, 10.5]], { smoothing })!
      expect(outline.every(([x, y]) => x >= 0 && y >= 0 && x <= size && y <= size)).toBe(true)
      expect(Math.abs(polygonArea(outline) - pixels) / pixels).toBeLessThan(0.005)
    }
  })

  it('keeps a piece narrower than the smoothing instead of losing it', () => {
    // Two pixels wide: a sigma-2 blur never reaches 0.5 inside it.
    const width = 50
    const height = 10
    const data = new Uint8Array(width * height)
    for (let y = 4; y < 6; y++) for (let x = 5; x < 45; x++) data[y * width + x] = 1
    const outline = maskToOutline({ data, width, height }, [[20.5, 4.5]], { smoothing: 2 })!
    expect(outline).not.toBeNull()
    expect(Math.abs(polygonArea(outline) - 80) / 80).toBeLessThan(0.01)
  })

  it('keeps the click inside the outline when smoothing splits the piece', () => {
    // Two discs joined by a bridge two pixels wide, which a sigma-4 blur
    // pinches off.
    const width = 220
    const height = 160
    const joined = (smallRadius: number) => {
      const data = new Uint8Array(width * height)
      const disc = (cx: number, cy: number, radius: number) => {
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius ** 2) data[y * width + x] = 1
        }
      }
      disc(60, 80, 30)
      disc(110, 80, smallRadius)
      for (let y = 79; y < 81; y++) for (let x = 60; x < 110; x++) data[y * width + x] = 1
      return { data, width, height }
    }
    const large: Point = [60, 80]
    const small: Point = [110, 80]

    // A crumb (3% of the piece) is shed when the click is on the rest.
    const crumb = joined(4)
    const fromLarge = maskToOutline(crumb, [large], { smoothing: 4 })!
    expect(pointInPolygon(large, fromLarge)).toBe(true)
    expect(pointInPolygon(small, fromLarge)).toBe(false)
    // A click on the crumb keeps the whole piece: its loop alone is not the object.
    const fromSmall = maskToOutline(crumb, [small], { smoothing: 4 })!
    expect(pointInPolygon(small, fromSmall)).toBe(true)
    expect(pointInPolygon(large, fromSmall)).toBe(true)

    // A part too big to shed (a fifth of the piece) stays, whichever part was clicked.
    const part = joined(16)
    const pixels = part.data.reduce((sum, value) => sum + value, 0)
    for (const seed of [large, small]) {
      const outline = maskToOutline(part, [seed], { smoothing: 4 })!
      expect(pointInPolygon(large, outline)).toBe(true)
      expect(pointInPolygon(small, outline)).toBe(true)
      expect(Math.abs(polygonArea(outline) - pixels) / pixels).toBeLessThan(0.02)
    }
  })

  it('smooths a small object less instead of drawing it smaller', () => {
    // Strong smoothing moves a tightly curved edge inwards; the outline must
    // still enclose the object, and still be smoother than the pixel steps.
    for (const radius of [8, 18, 25, 50]) {
      const size = 2 * radius + 140
      const centre = size / 2
      const data = new Uint8Array(size * size)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - centre) ** 2 + (y - centre) ** 2 <= radius ** 2) data[y * size + x] = 1
      const pixels = data.reduce((sum, value) => sum + value, 0)
      for (const smoothing of [8, 20]) {
        const outline = maskToOutline({ data, width: size, height: size }, [[centre + 0.5, centre + 0.5]], { smoothing })!
        expect(Math.abs(polygonArea(outline) - pixels) / pixels).toBeLessThan(0.02)
        const distances = outline.map(([x, y]) => Math.hypot(x - centre - 0.5, y - centre - 0.5))
        expect(Math.max(...distances) - Math.min(...distances)).toBeLessThan(1)
      }
    }
  })

  it('blurs only near the edge, with the same result as blurring everything', () => {
    // A disc with a notch and a hole-free bump, touching nothing; compared
    // with the plain two-pass sum over every pixel.
    const width = 90
    const height = 70
    const data = new Uint8Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inDisc = (x - 40) ** 2 + (y - 35) ** 2 <= 18 ** 2
        const inBump = Math.abs(x - 62) < 6 && Math.abs(y - 35) < 3
        const inNotch = Math.abs(x - 40) < 2 && y < 30
        if ((inDisc || inBump) && !inNotch) data[y * width + x] = 1
      }
    }
    for (const sigma of [0.7, 2, 5]) {
      const radius = Math.ceil(3 * sigma)
      const kernel = Array.from({ length: 2 * radius + 1 }, (_, index) => Math.exp(-((index - radius) ** 2) / (2 * sigma * sigma)))
      const total = kernel.reduce((sum, value) => sum + value, 0)
      const pass = (source: ArrayLike<number>, stepX: number, stepY: number) =>
        Float64Array.from({ length: width * height }, (_, index) => {
          const x = index % width
          const y = (index - x) / width
          let sum = 0
          for (let offset = -radius; offset <= radius; offset++) {
            const sx = x + offset * stepX
            const sy = y + offset * stepY
            if (sx >= 0 && sx < width && sy >= 0 && sy < height) sum += (source[sy * width + sx] * kernel[offset + radius]) / total
          }
          return sum
        })
      const plain = pass(pass(data, 1, 0), 0, 1)
      const fast = gaussianBlur({ data, width, height }, sigma)
      const worst = plain.reduce((most, value, index) => Math.max(most, Math.abs(value - fast[index])), 0)
      expect(worst).toBeLessThan(1e-5)
    }
  })

  it('smooths a ragged mask into a cleaner outline of the same object', () => {
    // A disc of radius 40 with 3-pixel bumps every few degrees, like nuclei on
    // an organoid's edge.
    const size = 120
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const angle = Math.atan2(y - 60, x - 60)
        const radius = 40 + 3 * (Math.sin(angle * 36) > 0 ? 1 : 0)
        if ((x - 60) ** 2 + (y - 60) ** 2 <= radius ** 2) data[y * size + x] = 1
      }
    }
    const raw = maskToOutline({ data, width: size, height: size }, [[60.5, 60.5]], { smoothing: 0 })!
    const smooth = maskToOutline({ data, width: size, height: size }, [[60.5, 60.5]], { smoothing: 3 })!
    expect(smooth.length).toBeLessThan(raw.length / 2)
    // The same object: area within 10% of the raw outline, centred in place.
    expect(Math.abs(polygonArea(smooth) - polygonArea(raw)) / polygonArea(raw)).toBeLessThan(0.1)
    const centre = smooth.reduce(([sx, sy], [x, y]) => [sx + x / smooth.length, sy + y / smooth.length], [0, 0])
    expect(Math.hypot(centre[0] - 60.5, centre[1] - 60.5)).toBeLessThan(1.5)
  })

  it('stays out of pixels existing objects own', () => {
    // A new disc overlapping an existing object's outline by a third.
    const size = 100
    const existing: Point[] = Array.from({ length: 48 }, (_, index) => {
      const angle = (index / 48) * 2 * Math.PI
      return [35 + 20 * Math.cos(angle), 50 + 20 * Math.sin(angle)]
    })
    const taken = rasteriseRings([existing], size, size)
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - 62) ** 2 + (y - 50) ** 2 <= 400) data[y * size + x] = 1
    const free = data.reduce((sum, value, index) => sum + (value && !taken[index] ? 1 : 0), 0)
    for (const smoothing of [0, 2]) {
      const outline = maskToOutline({ data, width: size, height: size }, [[70.5, 50.5]], { smoothing, avoid: [existing] })!
      const pixels = rasteriseRings([outline], size, size)
      const shared = pixels.reduce((sum, value, index) => sum + (value && taken[index] ? 1 : 0), 0)
      expect(shared).toBe(0)
      expect(Math.abs(polygonArea(outline) - free) / free).toBeLessThan(0.03)
    }
  })

  it('runs straight along a neighbour\'s diagonal edge instead of tracing its pixel steps', () => {
    // The existing object is everything above a line of slope 0.56; its
    // pixels form a staircase the new outline mustn't copy.
    const size = 100
    const line = (x: number) => 20 + 0.56 * x
    const existing: Point[] = [[0, 0], [size, 0], [size, line(size)], [0, line(0)]]
    const taken = rasteriseRings([existing], size, size)
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x - 50) ** 2 + (y - 60) ** 2 <= 30 ** 2) data[y * size + x] = 1
    for (const smoothing of [0, 2]) {
      const outline = maskToOutline({ data, width: size, height: size }, [[50.5, 75.5]], { smoothing, avoid: [existing] })!
      const pixels = rasteriseRings([outline], size, size)
      expect(pixels.some((value, index) => value === 1 && taken[index] === 1)).toBe(false)
      // About 55 px of shared edge: a straight run needs a few vertices, steps need dozens.
      const alongSeam = outline.filter(([x, y]) => Math.abs(y - line(x)) < 2)
      expect(alongSeam.length).toBeLessThanOrEqual(6)
      // Never past the neighbour's edge: where it would cross, it is cut along it.
      expect(outline.every(([x, y]) => y > line(x) - 1e-6)).toBe(true)
    }
  })

  it('keeps big outlines within budget by simplifying, not thinning', () => {
    const size = 900
    const data = new Uint8Array(size * size)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const angle = Math.atan2(y - 450, x - 450)
        const radius = 400 + 2 * Math.sin(angle * 150)
        if ((x - 450) ** 2 + (y - 450) ** 2 <= radius ** 2) data[y * size + x] = 1
      }
    }
    const outline = maskToOutline({ data, width: size, height: size }, [[450.5, 450.5]], { smoothing: 0 })!
    expect(outline.length).toBeLessThanOrEqual(160)
    // Simplification keeps vertices on the edge (radius 398-402), so the
    // outline never cuts deep into the object.
    const deepest = Math.min(...outline.map(([x, y]) => Math.hypot(x - 450.5, y - 450.5)))
    expect(deepest).toBeGreaterThan(395)
  })
})
