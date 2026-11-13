import { clipOutline } from '../annotations/clip'
import { offsetToArea, pointInPolygon, polygonArea, simplifyOutline } from '../annotations/geometry'
import { rasterise } from '../annotations/raster'
import type { Point } from '../annotations/types'

// Turns a model's binary mask into one editable outline: drop pixels that
// existing objects own, keep the connected piece the user pointed at, fill
// its holes (the editor has one exterior ring), optionally smooth it, trace
// its boundary, simplify it and give it back the mask's area. Pure, so it is
// unit-tested.

/** Row-major, 1 inside. */
export type BinaryMask = { data: Uint8Array; width: number; height: number }

/** Outlines from masks get the same vertex budget as freehand outlines. */
const OUTLINE_TOLERANCE = 1
const OUTLINE_MAX_VERTICES = 160
/** The traced level: halfway between outside (0) and inside (1). */
const LEVEL = 0.5
/**
 * A smoothed outline must enclose the piece's pixel count to within this
 * share once its area is corrected. Smoothing that costs more (a small object
 * shrinking, a part pinched off, a piece narrower than the blur) is tried
 * again weaker, so a strong setting never changes what the object is.
 */
const SMOOTHED_AREA_TOLERANCE = 0.02
/** Each further try smooths this much less; below `MIN_SMOOTHING` the exact outline is used. */
const WEAKER_SMOOTHING = 0.7
const MIN_SMOOTHING = 0.5
/** The area correction only makes up for sub-pixel losses (px). */
const MAX_AREA_OFFSET = 1

export type OutlineOptions = {
  /** Gaussian sigma (px) applied to the piece before tracing; 0 follows the mask exactly. */
  smoothing: number
  /**
   * Outlines of existing objects the result stays out of. Their pixels
   * (pixel-centre rule) are removed from the mask first, so the piece and
   * its pixel count are the new object's own. Smoothing and the area
   * correction can still reach a little into them, so the finished outline
   * is cut out of them, which lays it exactly along their edges. A piece
   * enclosing an object still covers it (one ring has no holes).
   */
  avoid?: readonly (readonly Point[])[]
}

/**
 * The outline of the mask piece containing the first seed that hits it (or
 * of the largest piece), in viewer coordinates (pixel x spans [x, x + 1)).
 * The outline encloses as many px² as the piece (holes filled) has pixels
 * and stays on the image. Null for an empty mask.
 */
export function maskToOutline(
  mask: BinaryMask,
  seeds: readonly Point[],
  options: OutlineOptions = { smoothing: 0 },
): Point[] | null {
  const avoid = options.avoid ?? []
  const taken = avoid.length > 0 ? rasterise(avoid, mask.width, mask.height) : null
  const radius = kernelRadius(options.smoothing)
  const piece = selectComponent(taken ? withoutTaken(mask, taken) : mask, seeds, radius + 1)
  if (!piece) return null
  fillHoles(piece)
  const pixels = piece.data.reduce((sum, value) => sum + value, 0)
  // Simplifying cuts chords inside curves, smoothing rounds corners off, and
  // even the exact trace cuts pixel corners: together 1-2% of a small
  // object. Measurements rasterise the outline, so it gets the mask's area
  // back, without leaving the image (the mask covers the whole image).
  const finish = (ring: Point[] | null): Point[] | null => {
    const simplified = ring && simplifyOutline(ring, { tolerance: OUTLINE_TOLERANCE, maxVertices: OUTLINE_MAX_VERTICES })
    return simplified && offsetToArea(simplified, pixels, MAX_AREA_OFFSET, mask)
  }
  const outline =
    smoothedOutline(piece, pixels, options.smoothing, finish) ??
    finish(largestRing(traceIsolines({ ...piece, data: Float32Array.from(piece.data) })))
  if (!outline) return null
  return avoid.length > 0 ? clipOutline(outline, avoid) : outline
}

/**
 * The piece's outline smoothed by `sigma`, or by less where that much would
 * change its area (see `SMOOTHED_AREA_TOLERANCE`); null when no smoothing
 * keeps it, or none was asked for.
 *
 * A blur moves a curved edge inwards by about sigma² / 2r, which the area
 * correction undoes up to `MAX_AREA_OFFSET`. So a small object starts at the
 * sigma a disc of its area can take: its outline is smoothed less, not drawn
 * smaller.
 */
function smoothedOutline(
  piece: Crop,
  pixels: number,
  sigma: number,
  finish: (ring: Point[] | null) => Point[] | null,
): Point[] | null {
  if (!(sigma > 0)) return null
  const radius = Math.sqrt(pixels / Math.PI)
  for (let s = Math.min(sigma, Math.sqrt(2 * MAX_AREA_OFFSET * radius)); s >= MIN_SMOOTHING; s *= WEAKER_SMOOTHING) {
    const outline = finish(clickedRing(traceIsolines({ ...piece, data: gaussianBlur(piece, s) }), piece.seed))
    if (outline && Math.abs(polygonArea(outline) - pixels) <= SMOOTHED_AREA_TOLERANCE * pixels) return outline
  }
  return null
}

/** A copy of the mask without the taken pixels. */
function withoutTaken(mask: BinaryMask, taken: Uint8Array): BinaryMask {
  const data = Uint8Array.from(mask.data)
  for (let index = 0; index < data.length; index++) if (taken[index]) data[index] = 0
  return { ...mask, data }
}

function largestRing(rings: Point[][]): Point[] | null {
  return rings.reduce<Point[] | null>(
    (best, ring) => (best === null || polygonArea(ring) > polygonArea(best) ? ring : best),
    null,
  )
}

/**
 * Blurring can pinch a thin bridge into two loops. The one to keep is the
 * loop around the click that chose the piece, not simply the largest, which
 * would leave the click outside its own outline. Null when the blur erased
 * what was under the click; without a click, the largest loop.
 */
function clickedRing(rings: Point[][], seed: Point | null): Point[] | null {
  return largestRing(seed ? rings.filter((ring) => pointInPolygon(seed, ring)) : rings)
}

/**
 * A crop around one piece with an empty border `margin` pixels wide; crop
 * pixel (0, 0) is image pixel (x0, y0). `seed` is the seed that chose the
 * piece, null for the largest piece.
 */
type Crop = BinaryMask & { x0: number; y0: number; seed: Point | null }

/** The 4-connected piece under a seed, or the largest piece, cropped to its bounds plus `margin`. */
export function selectComponent(mask: BinaryMask, seeds: readonly Point[], margin = 1): Crop | null {
  const { data, width, height } = mask
  const labels = new Int32Array(width * height)
  const queue = new Int32Array(width * height)

  // Flood-fills one piece from `start`; returns its pixel count and bounds.
  const fill = (start: number, label: number) => {
    let head = 0
    let tail = 0
    queue[tail++] = start
    labels[start] = label
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    const visit = (next: number) => {
      if (data[next] && !labels[next]) {
        labels[next] = label
        queue[tail++] = next
      }
    }
    while (head < tail) {
      const index = queue[head++]
      const x = index % width
      const y = (index - x) / width
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0) visit(index - 1)
      if (x < width - 1) visit(index + 1)
      if (y > 0) visit(index - width)
      if (y < height - 1) visit(index + width)
    }
    return { size: tail, minX, minY, maxX, maxY }
  }

  let chosen: { label: number; minX: number; minY: number; maxX: number; maxY: number } | null = null
  let seed: Point | null = null
  for (const [x, y] of seeds) {
    const px = Math.floor(x)
    const py = Math.floor(y)
    if (px < 0 || py < 0 || px >= width || py >= height || !data[py * width + px]) continue
    chosen = { label: 1, ...fill(py * width + px, 1) }
    seed = [x, y]
    break
  }
  if (!chosen) {
    let best = 0
    let label = 0
    for (let index = 0; index < data.length; index++) {
      if (!data[index] || labels[index]) continue
      const piece = fill(index, ++label)
      if (piece.size > best) {
        best = piece.size
        chosen = { label, ...piece }
      }
    }
  }
  if (!chosen) return null

  const x0 = chosen.minX - margin
  const y0 = chosen.minY - margin
  const cropWidth = chosen.maxX - chosen.minX + 1 + 2 * margin
  const cropHeight = chosen.maxY - chosen.minY + 1 + 2 * margin
  const crop = new Uint8Array(cropWidth * cropHeight)
  for (let y = chosen.minY; y <= chosen.maxY; y++) {
    for (let x = chosen.minX; x <= chosen.maxX; x++) {
      if (labels[y * width + x] === chosen.label) crop[(y - y0) * cropWidth + (x - x0)] = 1
    }
  }
  return { data: crop, width: cropWidth, height: cropHeight, x0, y0, seed }
}

/** Fills every background region not 4-connected to the crop's border. */
export function fillHoles(crop: BinaryMask): void {
  const { data, width, height } = crop
  const outside = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let tail = 0
  // The crop's border is always background, so (0, 0) reaches all outside pixels.
  outside[0] = 1
  queue[tail++] = 0
  const visit = (next: number) => {
    if (!data[next] && !outside[next]) {
      outside[next] = 1
      queue[tail++] = next
    }
  }
  for (let head = 0; head < tail; head++) {
    const index = queue[head]
    const x = index % width
    const y = (index - x) / width
    if (x > 0) visit(index - 1)
    if (x < width - 1) visit(index + 1)
    if (y > 0) visit(index - width)
    if (y < height - 1) visit(index + width)
  }
  for (let index = 0; index < data.length; index++) if (!outside[index]) data[index] = 1
}

// --- smoothing -------------------------------------------------------------------

/** Kernel half-width: three sigmas hold all but 0.3% of the Gaussian. */
function kernelRadius(sigma: number): number {
  return sigma > 0 ? Math.ceil(3 * sigma) : 0
}

/**
 * Separable Gaussian blur of a 0/1 crop. Its 0.5 level runs where the edge
 * was on straight stretches, cuts across small bumps and fills small notches.
 * The crop's margin is at least the kernel radius, so nothing leaks off it.
 *
 * Only pixels within the kernel's reach of an edge differ from the mask, so
 * the others are copied instead of summed (a summed-area table tells them
 * apart): the cost follows the object's perimeter, not its area.
 */
export function gaussianBlur(crop: BinaryMask, sigma: number): Float32Array {
  const { data, width, height } = crop
  const radius = kernelRadius(sigma)
  const kernel = new Float64Array(2 * radius + 1)
  let total = 0
  for (let offset = -radius; offset <= radius; offset++) {
    total += kernel[offset + radius] = Math.exp(-(offset * offset) / (2 * sigma * sigma))
  }
  for (let index = 0; index < kernel.length; index++) kernel[index] /= total

  // table[(y, x)] = mask pixels above and to the left of (x, y).
  const stride = width + 1
  const table = new Int32Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      table[(y + 1) * stride + x + 1] = data[y * width + x] + table[y * stride + x + 1] + table[(y + 1) * stride + x] - table[y * stride + x]
    }
  }
  /** Mask pixels in the window reaching `radius` (and `reachY` rows) around (x, y), cut off at the crop. */
  const inside = (x: number, y: number, reachY: number) => {
    const x0 = Math.max(0, x - radius)
    const x1 = Math.min(width, x + radius + 1)
    const y0 = Math.max(0, y - reachY)
    const y1 = Math.min(height, y + reachY + 1)
    return table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0]
  }
  const span = 2 * radius + 1

  const rows = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const count = inside(x, y, 0)
      if (count === 0) continue
      if (count === span) {
        rows[y * width + x] = 1
        continue
      }
      let sum = 0
      for (let offset = -radius; offset <= radius; offset++) {
        const sx = x + offset
        if (sx >= 0 && sx < width) sum += data[y * width + sx] * kernel[offset + radius]
      }
      rows[y * width + x] = sum
    }
  }
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const count = inside(x, y, radius)
      if (count === 0) continue
      if (count === span * span) {
        out[y * width + x] = 1
        continue
      }
      let sum = 0
      for (let offset = -radius; offset <= radius; offset++) {
        const sy = y + offset
        if (sy >= 0 && sy < height) sum += rows[sy * width + x] * kernel[offset + radius]
      }
      out[y * width + x] = sum
    }
  }
  return out
}

// --- tracing ---------------------------------------------------------------------
//
// Marching squares at level 0.5 over pixel centres, like skimage's
// find_contours (which if-analysis uses to export masks). On a 0/1 field the
// line runs exactly halfway between inside and outside centres, so
// re-rasterising it gives the same pixels back; on a smoothed field each
// point is interpolated along its cell edge. Saddles separate diagonal
// foreground unless the cell's centre is above the level (skimage's default
// for 0/1 data, where the centre is exactly 0.5).
//
// Cell corners: tl = 8, tr = 4, br = 2, bl = 1. Edges T, R, B, L. Each case
// lists directed segments with the foreground on their left.

type Edge = 'T' | 'R' | 'B' | 'L'
const SEGMENTS: Record<number, [Edge, Edge][]> = {
  1: [['B', 'L']],
  2: [['R', 'B']],
  3: [['R', 'L']],
  4: [['T', 'R']],
  5: [['T', 'R'], ['B', 'L']],
  6: [['T', 'B']],
  7: [['T', 'L']],
  8: [['L', 'T']],
  9: [['B', 'T']],
  10: [['L', 'T'], ['R', 'B']],
  11: [['R', 'T']],
  12: [['L', 'R']],
  13: [['B', 'R']],
  14: [['L', 'B']],
}
/** Saddles whose centre is inside: the foreground joins and the background corners are cut off. */
const JOINED_SADDLES: Record<number, [Edge, Edge][]> = {
  5: [['T', 'L'], ['B', 'R']],
  10: [['R', 'T'], ['L', 'B']],
}

/** Every closed level-0.5 line of a crop's field, in viewer coordinates. */
export function traceIsolines(crop: { data: Float32Array; width: number; height: number; x0: number; y0: number }): Point[][] {
  const { data, width, height, x0, y0 } = crop
  // Edges are identified by the pixel they start at: horizontal edges run to
  // the right neighbour, vertical edges to the one below.
  const horizontal = (x: number, y: number) => 2 * (y * width + x)
  const vertical = (x: number, y: number) => 2 * (y * width + x) + 1
  const edgeId = (edge: Edge, x: number, y: number) =>
    edge === 'T' ? horizontal(x, y) : edge === 'B' ? horizontal(x, y + 1) : edge === 'L' ? vertical(x, y) : vertical(x + 1, y)

  const next = new Map<number, number>()
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const index = y * width + x
      const [tl, tr, br, bl] = [data[index], data[index + 1], data[index + width + 1], data[index + width]]
      const code = (+(tl >= LEVEL) << 3) | (+(tr >= LEVEL) << 2) | (+(br >= LEVEL) << 1) | +(bl >= LEVEL)
      const joined = (code === 5 || code === 10) && (tl + tr + br + bl) / 4 > LEVEL
      for (const [from, to] of (joined ? JOINED_SADDLES : SEGMENTS)[code] ?? []) {
        next.set(edgeId(from, x, y), edgeId(to, x, y))
      }
    }
  }

  // Where the line crosses an edge, by linear interpolation between its two
  // pixel centres; pixel centres sit at +0.5 in viewer coordinates.
  const crossing = (id: number): Point => {
    const pixel = id >> 1
    const x = pixel % width
    const y = (pixel - x) / width
    const a = data[pixel]
    const b = id & 1 ? data[pixel + width] : data[pixel + 1]
    const t = (LEVEL - a) / (b - a)
    return id & 1 ? [x + x0 + 0.5, y + t + y0 + 0.5] : [x + t + x0 + 0.5, y + y0 + 0.5]
  }

  const rings: Point[][] = []
  while (next.size > 0) {
    const start: number = next.keys().next().value!
    const ring: Point[] = []
    let id = start
    do {
      ring.push(crossing(id))
      const to = next.get(id)!
      next.delete(id)
      id = to
    } while (id !== start && next.has(id))
    if (ring.length >= 3) rings.push(ring)
  }
  return rings
}
