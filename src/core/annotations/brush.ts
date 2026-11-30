import { difference, union, type Geom } from 'polyclip-ts'
import { clipToImage, distance, isUsableRing, nearestEdge, pointInPolygon, polygonArea, simplifyOutline, type ImageSize } from './geometry'
import type { Point } from './types'

// Reshaping an outline with a round brush, as QuPath's brush does: the disc
// pushes the edge. A stroke that starts inside the outline adds what the disc
// sweeps, one that starts outside takes it away. Polygon union and
// difference (as `clip.ts`), so the untouched part of the outline keeps its
// own vertices. Pure.

export type BrushMode = 'add' | 'remove'

/** Corners of the polygon standing in for the disc: 0.9% of the radius off a true circle. */
const DISC_CORNERS = 24
/** A relative area change this small means the brush touched nothing. */
const UNCHANGED_AREA = 1e-9
/**
 * A finished stroke is simplified to within this share of the brush's radius
 * (clamped, image px): the disc is placed by eye, so finer detail is its
 * polygon's corners and the pointer's steps, not intent. Never coarser than
 * a model's outline, so an edit can't roughen the part it didn't touch.
 */
const FINISH_TOLERANCE = { share: 0.03, min: 0.25, max: 1 }
const BRUSHED_MAX_VERTICES = 160

/**
 * Which outline a stroke starting at `point` reshapes, and how: the first
 * one it is inside is added to (list the draft first, so it wins where it
 * overlaps an object, as it does for selecting); outside them all, the one
 * whose edge is nearest is taken away from, since that is the edge the brush
 * was brought to. Null without outlines.
 */
export function brushTarget<Shape extends { points: readonly Point[] }>(
  point: Point,
  shapes: readonly Shape[],
): { shape: Shape; mode: BrushMode } | null {
  const inside = shapes.find((shape) => pointInPolygon(point, shape.points))
  if (inside) return { shape: inside, mode: 'add' }
  let nearest: Shape | null = null
  let nearestDistance = Infinity
  for (const shape of shapes) {
    const edge = nearestEdge(point, shape.points)
    const away = edge ? distance(point, edge.projected) : Infinity
    if (away < nearestDistance) {
      nearest = shape
      nearestDistance = away
    }
  }
  return nearest && { shape: nearest, mode: 'remove' }
}

/** The area a disc of `radius` sweeps moving straight from `from` to `to`, as a ring. */
export function sweptDisc(from: Point, to: Point, radius: number): Point[] {
  const half = DISC_CORNERS / 2
  const moved = from[0] !== to[0] || from[1] !== to[1]
  const heading = moved ? Math.atan2(to[1] - from[1], to[0] - from[0]) : 0
  const arc = (centre: Point, start: number, corners: number): Point[] =>
    Array.from({ length: corners }, (_, index): Point => {
      const angle = start + (index * Math.PI) / half
      return [centre[0] + radius * Math.cos(angle), centre[1] + radius * Math.sin(angle)]
    })
  // Standing still, one circle; moving, a half circle around each end
  // (both ends of each, which the straight sides join).
  return moved
    ? [...arc(to, heading - Math.PI / 2, half + 1), ...arc(from, heading + Math.PI / 2, half + 1)]
    : arc(from, 0, DISC_CORNERS)
}

/**
 * `ring` after the brush moved from `from` to `to`: with what it swept added
 * or taken away, kept on the image. Always one ring: holes are dropped (an
 * object has one, so brushing around a gap fills it) and of several pieces
 * the largest stays (cutting through an outline keeps its bigger part). The
 * brush never erases an outline: a step that would leave nothing does
 * nothing. Returns `ring` itself when nothing changed.
 */
export function brushStep(
  ring: Point[],
  from: Point,
  to: Point,
  radius: number,
  mode: BrushMode,
  image: ImageSize | null,
): Point[] {
  if (!(radius > 0)) return ring
  const swept = sweptDisc(from, to, radius)
  let pieces: ReturnType<typeof union>
  try {
    pieces = mode === 'add' ? union(asGeom(ring), asGeom(swept)) : difference(asGeom(ring), asGeom(swept))
  } catch {
    // polyclip-ts throws on some degenerate input; skipping one step of a
    // stroke beats losing the outline.
    return ring
  }
  let largest: Point[] | null = null
  for (const [exterior] of pieces) {
    const piece = openRing(exterior)
    if (!largest || polygonArea(piece) > polygonArea(largest)) largest = piece
  }
  if (!largest) return ring
  // Only adding can leave the image.
  const kept = mode === 'add' && image && leavesImage(largest, image) ? clipToImage(largest, image) : largest
  if (!isUsableRing(kept)) return ring
  const area = polygonArea(ring)
  return Math.abs(polygonArea(kept) - area) <= UNCHANGED_AREA * area ? ring : kept
}

/**
 * A brushed ring as it is kept: the arcs and steps of the stroke simplified
 * to an editable number of vertices. Null when nothing usable is left.
 */
export function finishBrushed(ring: readonly Point[], radius: number): Point[] | null {
  const { share, min, max } = FINISH_TOLERANCE
  const tolerance = Math.min(max, Math.max(min, radius * share))
  return simplifyOutline(ring, { tolerance, maxVertices: BRUSHED_MAX_VERTICES })
}

function leavesImage(ring: readonly Point[], image: ImageSize): boolean {
  return ring.some(([x, y]) => x < 0 || y < 0 || x > image.width || y > image.height)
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
