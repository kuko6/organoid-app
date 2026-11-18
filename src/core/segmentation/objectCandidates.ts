import { rasterise } from '../annotations/raster'
import type { Point } from '../annotations/types'
import type { PixelArray } from '../images/types'
import { fillHoles, type BinaryMask } from './maskOutline'
import { stretchToUint8 } from './samPreprocess'

// Where the objects of one image roughly are, so the model can be prompted on
// each without clicks (Outline all images, findObjects.ts). Made for compact
// objects on a plain background: a spheroid in bright field (darker than the
// background) or a nuclear stain (brighter). On a coarse grid the channel is
// smoothed and thresholded; the image border lies mostly on background, so
// its side is the background and dark-on-bright and bright-on-dark both work
// without a setting. Every piece of the other side, holes filled, is a
// candidate: a box and a point to prompt with, and the shape the model's
// outline is expected to match.
//
// The threshold depends on that side. Dark objects on a bright background
// (bright field) are split from it with Otsu's threshold: the background's
// light is uneven, and anything lower leaks into darker corners. The pieces
// then miss the paler rim, so their expected shape is grown by `RIM_CELLS`.
// Bright objects on a dark background (a stain) sit on an even, dark
// background, where Otsu would split a bright core from a dimmer rim instead;
// their edge is a quarter of the way up from the background (`EDGE_SHARE`).
// Pure.
//
// On the reference spheroid project (40 Cytation z-projections) the bright
// field pieces overlap the hand outlines with IoU 0.92 (area ×0.92), and
// their box padded by 12.5% contains every hand outline; the DAPI pieces
// overlap them with 0.958 (area ×1.01; Otsu: 0.879).

/** The grid's longest side (cells): fine enough to place a box, coarse enough to ignore texture. */
const GRID_SIDE = 256
/** Smoothing on the grid before the threshold (cells), so noise and texture don't split pieces. */
const GRID_BLUR = 2
/** The stretch the model's input gets (manifest normalization), so both see the same contrast. */
const STRETCH: [number, number] = [1, 99.5]
/** A piece touching this many image edges is background (uneven light), not an object. */
const BACKGROUND_EDGES = 3
/**
 * How far (cells) a dark piece's edge usually falls inside the object's:
 * Otsu leaves out the paler rim. Its expected shape is the piece grown by
 * this much (`growMask`), so a mask taking in the rim wins over one hugging
 * the piece, while one spilling into the background still loses. On the
 * reference spheroids 1 and 2 only changed images for the better (B5 0.935 →
 * 0.960 against the hand outline); 3 made G5 worse.
 */
export const RIM_CELLS = 2
/**
 * Where a bright object's edge is, as a share of the way from the
 * background's level up to the object's typical level (the median of
 * Otsu's object side). On the reference spheroids' DAPI 0.22-0.28 all gave
 * IoU 0.955 with the hand outlines, and 0.25 their area.
 */
const EDGE_SHARE = 0.25

/** A 0/1 mask on the coarse grid; one cell covers `scale` × `scale` image px. */
export type CoarseMask = BinaryMask & { scale: number }

export type Candidate = {
  /** The piece's bounds, [x0, y0, x1, y1] in viewer coordinates. */
  bounds: [number, number, number, number]
  /** The point deepest inside the piece, in viewer coordinates: where a + click goes. */
  centre: Point
  /** The piece's area in image px (its cells times scale²). */
  area: number
  /** The piece, holes filled, on the whole grid. */
  mask: CoarseMask
  /** Where the object's outline is expected: the piece, grown by `RIM_CELLS` for a dark object. */
  expected: CoarseMask
}

/** A float image on the grid, row-major. */
export type Grid = { data: Float32Array; width: number; height: number }

/**
 * The candidates of one channel, largest first: pieces of at least `minArea`
 * image px that touch fewer than three image edges. None when the channel is
 * flat.
 */
export function objectCandidates(
  plane: PixelArray,
  width: number,
  height: number,
  options: { minArea: number },
): Candidate[] {
  let stretched: Uint8Array
  try {
    stretched = stretchToUint8(plane, STRETCH)
  } catch {
    return [] // No intensity variation: nothing stands out.
  }
  const scale = Math.max(1, Math.ceil(Math.max(width, height) / GRID_SIDE))
  const grid = gaussianSmooth(downsample(stretched, width, height, scale), GRID_BLUR)
  const split = otsuThreshold(grid.data)
  if (!Number.isFinite(split)) return []
  const background = median(borderValues(grid))
  const backgroundHigh = background >= split
  // Dark objects on a bright background: Otsu (see the top).
  const threshold = backgroundHigh ? split : edgeThreshold(grid.data, split, background, EDGE_SHARE)
  const foreground = new Uint8Array(grid.data.length)
  for (let index = 0; index < foreground.length; index++) {
    foreground[index] = grid.data[index] >= threshold !== backgroundHigh ? 1 : 0
  }

  const minCells = options.minArea / (scale * scale)
  const labelled = labelPieces({ data: foreground, width: grid.width, height: grid.height })
  const filled = labelled.pieces
    // Filling holes never reaches past a piece's bounds, so smaller bounds can't make the area.
    .filter((piece) => (piece.maxX - piece.minX + 1) * (piece.maxY - piece.minY + 1) >= minCells)
    .filter((piece) => touchedEdges(piece, grid) < BACKGROUND_EDGES)
    .map((piece) => {
      const crop = filledCrop(labelled, piece)
      return { piece, crop, cells: count(crop.data) }
    })
    .filter(({ cells }) => cells >= minCells)
    .sort((a, b) => b.cells - a.cells)

  // A piece inside a larger one's filled holes belongs to that one.
  const taken = new Uint8Array(grid.data.length)
  const candidates: Candidate[] = []
  for (const { piece, crop, cells } of filled) {
    const mask = new Uint8Array(grid.data.length)
    let overlaps = false
    for (let y = 0; y < crop.height; y++) {
      for (let x = 0; x < crop.width; x++) {
        if (!crop.data[y * crop.width + x]) continue
        const index = (y + crop.y0) * grid.width + (x + crop.x0)
        if (taken[index]) overlaps = true
        mask[index] = 1
      }
    }
    if (overlaps) continue
    for (let index = 0; index < mask.length; index++) if (mask[index]) taken[index] = 1
    // The crop has an empty border, so the piece has a deepest cell.
    const [cx, cy] = deepestCell(crop)!.cell
    const coarse: CoarseMask = { data: mask, width: grid.width, height: grid.height, scale }
    candidates.push({
      bounds: [
        piece.minX * scale,
        piece.minY * scale,
        Math.min(width, (piece.maxX + 1) * scale),
        Math.min(height, (piece.maxY + 1) * scale),
      ],
      // The cell's centre, kept on the image where the last cells are partial.
      centre: [Math.min((crop.x0 + cx + 0.5) * scale, width - 0.5), Math.min((crop.y0 + cy + 0.5) * scale, height - 0.5)],
      area: cells * scale * scale,
      mask: coarse,
      expected: backgroundHigh ? growMask(coarse, RIM_CELLS) : coarse,
    })
  }
  return candidates
}

/** IoU of an outline (viewer coordinates) with a coarse mask, on the mask's grid (pixel-centre rule). */
export function outlineAgreement(outline: readonly Point[], reference: CoarseMask): number {
  return intersectionOverUnion(outlineCells(outline, reference), reference.data)
}

/** The cells of `grid` an outline (viewer coordinates) covers, by the pixel-centre rule. */
export function outlineCells(outline: readonly Point[], grid: CoarseMask): Uint8Array {
  const { width, height, scale } = grid
  return rasterise([outline.map(([x, y]): Point => [x / scale, y / scale])], width, height)
}

/** The mask grown by `cells` in every direction, diagonals included (a square reach). */
export function growMask(mask: CoarseMask, cells: number): CoarseMask {
  const { width, height } = mask
  // Separable: a square's reach is a row's reach, then a column's.
  const rows = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let dx = Math.max(0, x - cells); dx <= Math.min(width - 1, x + cells); dx++) {
        if (mask.data[y * width + dx]) {
          rows[y * width + x] = 1
          break
        }
      }
    }
  }
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let dy = Math.max(0, y - cells); dy <= Math.min(height - 1, y + cells); dy++) {
        if (rows[dy * width + x]) {
          data[y * width + x] = 1
          break
        }
      }
    }
  }
  return { ...mask, data }
}

/** The mean `outlineAgreement` of an outline with every expected shape; 0 without any. */
export function expectedAgreement(outline: readonly Point[], expected: readonly CoarseMask[]): number {
  if (expected.length === 0) return 0
  return expected.reduce((sum, shape) => sum + outlineAgreement(outline, shape), 0) / expected.length
}

/** IoU of two 0/1 masks of one size; 0 when both are empty. */
export function intersectionOverUnion(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let both = 0
  let either = 0
  for (let index = 0; index < a.length; index++) {
    if (a[index] && b[index]) both += 1
    if (a[index] || b[index]) either += 1
  }
  return either === 0 ? 0 : both / either
}

// --- grid ------------------------------------------------------------------------

/** The mean of each `scale` × `scale` square (fewer pixels at the right and bottom edges). */
export function downsample(data: ArrayLike<number>, width: number, height: number, scale: number): Grid {
  const gridWidth = Math.ceil(width / scale)
  const gridHeight = Math.ceil(height / scale)
  const sums = new Float64Array(gridWidth * gridHeight)
  const counts = new Float64Array(gridWidth * gridHeight)
  const column = Int32Array.from({ length: width }, (_, x) => Math.floor(x / scale))
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / scale) * gridWidth
    for (let x = 0; x < width; x++) {
      const cell = row + column[x]
      sums[cell] += data[y * width + x]
      counts[cell] += 1
    }
  }
  const out = new Float32Array(sums.length)
  for (let index = 0; index < out.length; index++) out[index] = sums[index] / counts[index]
  return { data: out, width: gridWidth, height: gridHeight }
}

/**
 * Separable Gaussian blur. Near the edges the kernel is renormalised over
 * the cells it covers, so the border keeps its level (it decides which side
 * is background).
 */
export function gaussianSmooth(grid: Grid, sigma: number): Grid {
  const { data, width, height } = grid
  const radius = Math.ceil(3 * sigma)
  const kernel = Float64Array.from({ length: 2 * radius + 1 }, (_, index) => {
    const offset = index - radius
    return Math.exp(-(offset * offset) / (2 * sigma * sigma))
  })
  const pass = (source: Float32Array, stepX: number, stepY: number) => {
    const out = new Float32Array(source.length)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0
        let weight = 0
        for (let offset = -radius; offset <= radius; offset++) {
          const sx = x + offset * stepX
          const sy = y + offset * stepY
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue
          const w = kernel[offset + radius]
          sum += source[sy * width + sx] * w
          weight += w
        }
        out[y * width + x] = sum / weight
      }
    }
    return out
  }
  return { data: pass(pass(data, 1, 0), 0, 1), width, height }
}

/**
 * Otsu's threshold over 256 bins between the values' minimum and maximum:
 * values at or above it form one class, the rest the other. NaN when all
 * values are equal.
 */
export function otsuThreshold(values: Float32Array): number {
  let min = Infinity
  let max = -Infinity
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  if (!(max > min)) return NaN
  const bins = 256
  const span = max - min
  const histogram = new Float64Array(bins)
  for (const value of values) histogram[Math.min(bins - 1, Math.floor(((value - min) / span) * bins))] += 1
  let total = 0
  let totalSum = 0
  for (let bin = 0; bin < bins; bin++) {
    total += histogram[bin]
    totalSum += bin * histogram[bin]
  }
  // The split after `split` that maximises the variance between the classes.
  let best = -1
  let split = 0
  let below = 0
  let belowSum = 0
  for (let bin = 0; bin < bins - 1; bin++) {
    below += histogram[bin]
    belowSum += bin * histogram[bin]
    const above = total - below
    if (below === 0 || above === 0) continue
    const difference = belowSum / below - (totalSum - belowSum) / above
    const variance = below * above * difference * difference
    if (variance > best) {
      best = variance
      split = bin
    }
  }
  return min + ((split + 1) * span) / bins
}

/**
 * `share` of the way from the background's level to the object's typical
 * level (the median of Otsu's object side): where a bright object's edge
 * starts rather than where its core gives way to its dimmer rim.
 */
function edgeThreshold(values: Float32Array, split: number, background: number, share: number): number {
  const objectSide = background >= split ? (value: number) => value < split : (value: number) => value >= split
  const level = median(Array.from(values).filter(objectSide))
  return background + share * (level - background)
}

function borderValues(grid: Grid): number[] {
  const { data, width, height } = grid
  const values: number[] = []
  for (let x = 0; x < width; x++) values.push(data[x], data[(height - 1) * width + x])
  for (let y = 1; y < height - 1; y++) values.push(data[y * width], data[y * width + width - 1])
  return values
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function count(data: Uint8Array): number {
  let total = 0
  for (let index = 0; index < data.length; index++) total += data[index]
  return total
}

// --- pieces ----------------------------------------------------------------------

type Piece = { label: number; minX: number; minY: number; maxX: number; maxY: number }
type Labelled = { labels: Int32Array; width: number; pieces: Piece[] }

/** The 4-connected pieces of a 0/1 mask (as the outline tracing joins pixels), with their bounds. */
function labelPieces(mask: BinaryMask): Labelled {
  const { data, width, height } = mask
  const labels = new Int32Array(width * height)
  const queue = new Int32Array(width * height)
  const pieces: Piece[] = []
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || labels[start]) continue
    const piece: Piece = { label: pieces.length + 1, minX: width, minY: height, maxX: -1, maxY: -1 }
    let tail = 0
    queue[tail++] = start
    labels[start] = piece.label
    const visit = (next: number) => {
      if (data[next] && !labels[next]) {
        labels[next] = piece.label
        queue[tail++] = next
      }
    }
    for (let head = 0; head < tail; head++) {
      const index = queue[head]
      const x = index % width
      const y = (index - x) / width
      if (x < piece.minX) piece.minX = x
      if (x > piece.maxX) piece.maxX = x
      if (y < piece.minY) piece.minY = y
      if (y > piece.maxY) piece.maxY = y
      if (x > 0) visit(index - 1)
      if (x < width - 1) visit(index + 1)
      if (y > 0) visit(index - width)
      if (y < height - 1) visit(index + width)
    }
    pieces.push(piece)
  }
  return { labels, width, pieces }
}

function touchedEdges(piece: Piece, grid: Grid): number {
  return +(piece.minX === 0) + +(piece.minY === 0) + +(piece.maxX === grid.width - 1) + +(piece.maxY === grid.height - 1)
}

/** Grid cell (0, 0) of the crop is grid cell (x0, y0). */
type Crop = BinaryMask & { x0: number; y0: number }

/** The piece cropped to its bounds with an empty one-cell border, holes filled. */
function filledCrop(labelled: Labelled, piece: Piece): Crop {
  const x0 = piece.minX - 1
  const y0 = piece.minY - 1
  const width = piece.maxX - piece.minX + 3
  const height = piece.maxY - piece.minY + 3
  const data = new Uint8Array(width * height)
  for (let y = piece.minY; y <= piece.maxY; y++) {
    for (let x = piece.minX; x <= piece.maxX; x++) {
      if (labelled.labels[y * labelled.width + x] === piece.label) data[(y - y0) * width + (x - x0)] = 1
    }
  }
  const crop = { data, width, height, x0, y0 }
  fillHoles(crop)
  return crop
}

/**
 * The cell of `mask` farthest from its edge (a chamfer distance: 1 along rows
 * and columns, √2 across), with that distance in cells; null for an empty
 * mask. For a candidate it is the safest place for a + click, also in a piece
 * that is not convex. Past the mask's sides is outside by default, so the
 * image edge is an edge too; `edgeInside` counts it as inside instead, so a
 * part running along the image edge is as deep as it is wide.
 */
export function deepestCell(mask: BinaryMask, options: { edgeInside?: boolean } = {}): { cell: Point; depth: number } | null {
  const { data, width, height } = mask
  const beyond = options.edgeInside ? Infinity : 0
  const distance = new Float32Array(width * height)
  for (let index = 0; index < distance.length; index++) distance[index] = data[index] ? Infinity : 0
  const diagonal = Math.SQRT2
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? beyond : distance[y * width + x])
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      if (!distance[index]) continue
      distance[index] = Math.min(distance[index], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + diagonal, at(x + 1, y - 1) + diagonal)
    }
  }
  let best = 0
  let deepest: Point | null = null
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const index = y * width + x
      if (!distance[index]) continue
      distance[index] = Math.min(distance[index], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + diagonal, at(x - 1, y + 1) + diagonal)
      // A mask filling the whole grid with edgeInside has no edge: no depth to tell.
      if (Number.isFinite(distance[index]) && distance[index] >= best) {
        best = distance[index]
        deepest = [x, y]
      }
    }
  }
  return deepest && { cell: deepest, depth: best }
}
