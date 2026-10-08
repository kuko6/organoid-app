import type { Point } from './types'

// Pure polygon helpers, shared by the drawing tools (renderer) and, later,
// clipping and rasterisation (core). Polygons are open rings in image pixels.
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
  if (points.length < 3) return 0
  const [originX, originY] = points[0]
  let twiceArea = 0
  for (let index = 0; index < points.length; index++) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    twiceArea += (current[0] - originX) * (next[1] - originY) - (next[0] - originX) * (current[1] - originY)
  }
  return Math.abs(twiceArea) / 2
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

function isUsable(points: readonly Point[]): boolean {
  return points.length >= 3 && polygonArea(points) >= MIN_POLYGON_AREA
}

/** A clicked polygon, cleaned; null when it encloses no area. */
export function preparePolygon(points: readonly Point[]): Point[] | null {
  const cleaned = cleanRing(points)
  return cleaned && isUsable(cleaned) ? cleaned : null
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
export function simplifyOutline(
  points: readonly Point[],
  options: { tolerance: number; maxVertices: number },
): Point[] | null {
  const cleaned = cleanRing(points)
  if (!cleaned || !isUsable(cleaned)) return null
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
  if (isUsable(result)) return result
  // Simplifying can collapse a very thin but valid loop; fall back to sampling.
  const fallback = capVertices(cleaned, options.maxVertices)
  return isUsable(fallback) ? fallback : null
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
    let farthest = threshold
    let farthestIndex = -1
    for (let index = start + 1; index < end; index++) {
      const squared = squaredDistanceToSegment(points[index], points[start], points[end])
      if (squared > farthest) {
        farthest = squared
        farthestIndex = index
      }
    }
    if (farthestIndex < 0) continue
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
