import type { Point } from './types'

// Pure polygon helpers, shared by the drawing tools (renderer) and the
// segmentation outlines (core). Polygons are open rings in image pixels.
// Ported from the WSI viewer's minimal surface.

/** Points closer than this (image px) are treated as duplicates. */
const DUPLICATE_DISTANCE = 0.5
const MIN_POLYGON_AREA = 1

const FREEHAND_MAX_VERTICES = 160
const FREEHAND_SIMPLIFY_TOLERANCE = 2
/** Bounds simplification work for very long strokes. */
const SIMPLIFY_INPUT_LIMIT = 4096
/** How fast the tolerance grows while an outline is over its vertex budget (1.5^12 ≈ 130×). */
const TOLERANCE_GROWTH = 1.5
const MAX_TOLERANCE_STEPS = 12

export function polygonArea(points: readonly Point[]): number {
  return Math.abs(signedArea(points))
}

/** Shoelace area; its sign gives the winding direction. */
function signedArea(points: readonly Point[]): number {
  if (points.length < 3) return 0
  const [originX, originY] = points[0]
  let twiceArea = 0
  for (let index = 0; index < points.length; index++) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    twiceArea += (current[0] - originX) * (next[1] - originY) - (next[0] - originX) * (current[1] - originY)
  }
  return twiceArea / 2
}

export function perimeter(points: readonly Point[]): number {
  let total = 0
  for (let index = 0; index < points.length; index++) total += distance(points[index], points[(index + 1) % points.length])
  return total
}

/**
 * Moves every edge of a ring outward by `offset` px (inward when negative).
 * Vertices move along their corner's bisector; sharp corners are limited to
 * twice the offset so they don't grow spikes. Meant for sub-pixel offsets:
 * larger ones can fold tight concave corners over themselves.
 */
export function offsetRing(points: readonly Point[], offset: number): Point[] {
  const winding = Math.sign(signedArea(points)) || 1
  const count = points.length
  // Outward unit normal of the edge from vertex `index` to the next one.
  const normal = (index: number): Point => {
    const [x0, y0] = points[index]
    const [x1, y1] = points[(index + 1) % count]
    const length = Math.hypot(x1 - x0, y1 - y0) || 1
    return [(winding * (y1 - y0)) / length, (winding * (x0 - x1)) / length]
  }
  return points.map(([x, y], index) => {
    const before = normal((index - 1 + count) % count)
    const after = normal(index)
    const bisector: Point = [before[0] + after[0], before[1] + after[1]]
    const length = Math.hypot(bisector[0], bisector[1])
    if (length < 1e-9) return [x, y] // The ring folds back on itself here.
    // Moving distance d along the bisector moves both edges by d·cos(half-angle).
    const cosine = length / 2
    const shift = offset / Math.max(cosine, 0.5)
    return [x + (bisector[0] / length) * shift, y + (bisector[1] / length) * shift]
  })
}

/**
 * Offsets a ring until it encloses `target` px² (two Newton steps on
 * area ≈ area₀ + perimeter·offset), never by more than `maxOffset` px.
 *
 * Given the image's size, vertices stop at its border and edges along the
 * border don't count as growing. Vertices are clamped rather than the ring
 * clipped, so vertex i of the result still comes from vertex i of `points`;
 * for an offset of a pixel or two the difference is negligible.
 */
export function offsetToArea(points: readonly Point[], target: number, maxOffset: number, image?: ImageSize): Point[] {
  const place = (ring: Point[]) => (image ? ring.map((point) => clampPoint(point, image)) : ring)
  let offset = 0
  let result = place(points.map(([x, y]): Point => [x, y]))
  for (let step = 0; step < 2; step++) {
    const length = image ? perimeterOffBorder(result, image) : perimeter(result)
    if (length === 0) break
    offset = Math.max(-maxOffset, Math.min(maxOffset, offset + (target - polygonArea(result)) / length))
    result = place(offsetRing(points, offset))
  }
  return result
}

// --- the image's extent ------------------------------------------------------------

/** An image's extent in viewer coordinates: [0, width] × [0, height]. */
export type ImageSize = { width: number; height: number }

/** Traced outlines can sit a hair off the border; this close counts as on it (px). */
const BORDER_TOLERANCE = 1e-3

export function boundingBox(points: readonly Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

/** The nearest point on the image. */
export function clampPoint([x, y]: Point, image: ImageSize): Point {
  return [Math.min(Math.max(x, 0), image.width), Math.min(Math.max(y, 0), image.height)]
}

/**
 * The part of a ring on the image (Sutherland-Hodgman against its four
 * sides). A ring that leaves and comes back stays one ring, joined by a
 * zero-width stretch along the border that encloses no pixels.
 */
export function clipToImage(points: readonly Point[], image: ImageSize): Point[] {
  const sides: { axis: 0 | 1; limit: number; inside: (value: number) => boolean }[] = [
    { axis: 0, limit: 0, inside: (x) => x >= 0 },
    { axis: 0, limit: image.width, inside: (x) => x <= image.width },
    { axis: 1, limit: 0, inside: (y) => y >= 0 },
    { axis: 1, limit: image.height, inside: (y) => y <= image.height },
  ]
  let ring = points.map(([x, y]): Point => [x, y])
  for (const { axis, limit, inside } of sides) {
    const clipped: Point[] = []
    for (let index = 0; index < ring.length; index++) {
      const previous = ring[(index - 1 + ring.length) % ring.length]
      const current = ring[index]
      if (inside(previous[axis]) !== inside(current[axis])) {
        const t = (limit - previous[axis]) / (current[axis] - previous[axis])
        const crossing: Point = [previous[0] + t * (current[0] - previous[0]), previous[1] + t * (current[1] - previous[1])]
        crossing[axis] = limit // Exactly on the border, whatever the rounding.
        clipped.push(crossing)
      }
      if (inside(current[axis])) clipped.push(current)
    }
    ring = clipped
  }
  return ring
}

/**
 * Moves a ring by (dx, dy), shortened so it doesn't go further off the
 * image than it already is.
 */
export function translateWithin(points: readonly Point[], dx: number, dy: number, image: ImageSize): Point[] {
  const { minX, minY, maxX, maxY } = boundingBox(points)
  const limit = (shift: number, min: number, max: number, extent: number) =>
    Math.min(Math.max(shift, Math.min(0, -min)), Math.max(0, extent - max))
  return translate(points, limit(dx, minX, maxX, image.width), limit(dy, minY, maxY, image.height))
}

/** The perimeter without edges that run along the image's border. */
function perimeterOffBorder(points: readonly Point[], image: ImageSize): number {
  const near = (a: number, b: number) => Math.abs(a - b) < BORDER_TOLERANCE
  const alongSide = (a: number, b: number, extent: number) => near(a, b) && (near(a, 0) || near(a, extent))
  let total = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    if (!alongSide(a[0], b[0], image.width) && !alongSide(a[1], b[1], image.height)) total += distance(a, b)
  }
  return total
}

/**
 * Drops repeated points and an explicit closing point. Rejects non-finite
 * coordinates outright: silently dropping them could join unrelated parts of
 * a stroke.
 */
export function cleanRing(points: readonly Point[]): Point[] | null {
  if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null
  const cleaned: Point[] = []
  for (const point of points) {
    const previous = cleaned[cleaned.length - 1]
    if (previous && distance(point, previous) < DUPLICATE_DISTANCE) continue
    cleaned.push([point[0], point[1]])
  }
  if (cleaned.length > 1 && distance(cleaned[0], cleaned[cleaned.length - 1]) < DUPLICATE_DISTANCE) {
    cleaned.pop()
  }
  return cleaned
}

/** At least a triangle enclosing at least 1 px². */
export function isUsableRing(points: readonly Point[]): boolean {
  return points.length >= 3 && polygonArea(points) >= MIN_POLYGON_AREA
}

/** A clicked polygon, cleaned; null when it encloses no area. */
export function preparePolygon(points: readonly Point[]): Point[] | null {
  const cleaned = cleanRing(points)
  return cleaned && isUsableRing(cleaned) ? cleaned : null
}

/**
 * A freehand stroke, cleaned and simplified to at most 160 editable vertices;
 * null when it encloses no area.
 */
export function prepareFreehand(points: readonly Point[]): Point[] | null {
  return simplifyOutline(points, { tolerance: FREEHAND_SIMPLIFY_TOLERANCE, maxVertices: FREEHAND_MAX_VERTICES })
}

/**
 * Cleans a closed outline and simplifies it to an editable number of
 * vertices (Ramer-Douglas-Peucker, with a growing tolerance while over
 * budget); null when it encloses no area.
 */
export function simplifyOutline(points: readonly Point[], options: { tolerance: number; maxVertices: number }): Point[] | null {
  const cleaned = cleanRing(points)
  if (!cleaned || !isUsableRing(cleaned)) return null
  const bounded = capVertices(cleaned, SIMPLIFY_INPUT_LIMIT)
  // Over budget, simplify harder rather than dropping points evenly: even
  // thinning cuts straight across bumps and leaves a chopped outline.
  let tolerance = options.tolerance
  let simplified = simplify(bounded, tolerance)
  for (let step = 0; simplified.length > options.maxVertices && step < MAX_TOLERANCE_STEPS; step++) {
    tolerance *= TOLERANCE_GROWTH
    simplified = simplify(bounded, tolerance)
  }
  const result = capVertices(simplified.length >= 3 ? simplified : bounded, options.maxVertices)
  if (isUsableRing(result)) return result
  // Simplifying can collapse a very thin but valid loop; fall back to sampling.
  const fallback = capVertices(cleaned, options.maxVertices)
  return isUsableRing(fallback) ? fallback : null
}

/** Evenly samples down to `maximum` points, keeping their order. */
function capVertices(points: readonly Point[], maximum: number): Point[] {
  if (points.length <= maximum) return points.map(([x, y]) => [x, y])
  return Array.from({ length: maximum }, (_, index) => {
    const [x, y] = points[Math.round((index * (points.length - 1)) / (maximum - 1))]
    return [x, y]
  })
}

/** Iterative Ramer-Douglas-Peucker (no recursion, so long strokes can't overflow the stack). */
function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points]
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  const threshold = tolerance * tolerance
  while (stack.length > 0) {
    const [start, end] = stack.pop()!
    let farthest = -1
    let farthestIndex = -1
    for (let index = start + 1; index < end; index++) {
      const squared = squaredDistanceToSegment(points[index], points[start], points[end])
      if (squared > farthest) {
        farthest = squared
        farthestIndex = index
      }
    }
    if (farthestIndex < 0 || farthest <= threshold) continue
    keep[farthestIndex] = 1
    stack.push([start, farthestIndex], [farthestIndex, end])
  }
  return points.filter((_, index) => keep[index] === 1)
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function projectOntoSegment(point: Point, start: Point, end: Point): Point {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared))
  return [start[0] + t * dx, start[1] + t * dy]
}

function squaredDistanceToSegment(point: Point, start: Point, end: Point): number {
  const [x, y] = projectOntoSegment(point, start, end)
  return (point[0] - x) ** 2 + (point[1] - y) ** 2
}

/** The edge of a closed ring nearest to `point`: insert a vertex at `insertAt` to split it. */
export function nearestEdge(point: Point, ring: readonly Point[]): { insertAt: number; projected: Point } | null {
  if (ring.length < 2) return null
  let best: { insertAt: number; projected: Point } | null = null
  let bestDistance = Infinity
  for (let index = 0; index < ring.length; index++) {
    const projected = projectOntoSegment(point, ring[index], ring[(index + 1) % ring.length])
    const squared = (point[0] - projected[0]) ** 2 + (point[1] - projected[1]) ** 2
    if (squared < bestDistance) {
      bestDistance = squared
      best = { insertAt: index + 1, projected }
    }
  }
  return best
}

/** Ray casting; points exactly on an edge may fall either way. */
export function pointInPolygon([x, y]: Point, ring: readonly Point[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Moves every point by the same offset. */
export function translate(points: readonly Point[], dx: number, dy: number): Point[] {
  return points.map(([x, y]) => [x + dx, y + dy])
}
