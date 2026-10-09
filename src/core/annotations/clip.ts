import { difference, type Geom } from 'polyclip-ts'
import { boundingBox, isUsableRing, polygonArea } from './geometry'
import type { Point } from './types'

// Keeps a new or edited outline out of existing objects (overlap rule
// "clip"). A polygon difference rather than a pixel mask, so the result runs
// exactly along its neighbours' edges and keeps the user's own vertices
// everywhere else. Pure.

/** A relative area change this small means the outline touched nothing. */
const UNCHANGED_AREA = 1e-9

/**
 * `points` minus every ring in `others`: the largest piece left, as one open
 * ring, or `points` itself when nothing overlaps. Holes are dropped (an
 * object has one ring), so an outline drawn around a whole object still
 * covers it, as model outlines do. Null when nothing usable is left.
 */
export function clipOutline(points: Point[], others: readonly (readonly Point[])[]): Point[] | null {
  const box = boundingBox(points)
  const nearby = others.filter((ring) => ring.length >= 3 && boxesOverlap(box, boundingBox(ring)))
  if (nearby.length === 0) return points
  let pieces: ReturnType<typeof difference>
  try {
    pieces = difference(asGeom(points), ...nearby.map(asGeom))
  } catch {
    // polyclip-ts throws on some degenerate input (e.g. collapsed rings);
    // keeping the outline as drawn beats losing it.
    return points
  }
  let largest: Point[] | null = null
  for (const [exterior] of pieces) {
    const ring = openRing(exterior)
    if (!largest || polygonArea(ring) > polygonArea(largest)) largest = ring
  }
  if (!largest || !isUsableRing(largest)) return null
  const area = polygonArea(points)
  return Math.abs(polygonArea(largest) - area) <= UNCHANGED_AREA * area ? points : largest
}

function asGeom(ring: readonly Point[]): Geom {
  return [ring.map(([x, y]): [number, number] => [x, y])]
}

/** polyclip-ts closes its rings by repeating the first point. */
function openRing(ring: readonly [number, number][]): Point[] {
  const points = ring.map(([x, y]): Point => [x, y])
  const [first, last] = [points[0], points[points.length - 1]]
  if (points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop()
  return points
}

type Box = ReturnType<typeof boundingBox>

function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY
}
