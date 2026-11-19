import { distance } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'

// A freehand outline may take several strokes: letting go where it started
// closes it, letting go anywhere else pauses it (to pan, zoom or rest), and
// the next stroke draws on from its end. The outline is one list of points;
// `starts` holds the index where each stroke began, so Backspace can take
// back a stroke and thinning keeps where they join.

/** Letting go this close (CSS px) to the outline's first point closes it. */
export const CLOSE_SCREEN_DISTANCE = 12

/**
 * CSS px per image px, from two samples of one stroke; null when they are
 * too close on screen to measure it. Tools see image and screen positions
 * but not the zoom, and a drag can't pan, so this holds until the stroke ends.
 */
export function screenScale(image: [Point, Point], screen: [Point, Point], minScreenDistance: number): number | null {
  const onScreen = distance(screen[0], screen[1])
  const inImage = distance(image[0], image[1])
  return onScreen >= minScreenDistance && inImage > 0 ? onScreen / inImage : null
}

/**
 * The outline ends where it started, so letting go closes it. It must have
 * gone well away from its start first: a stroke that wiggles near where it
 * began isn't an outline yet.
 */
export function closesOutline(points: readonly Point[], scale: number | null): boolean {
  if (scale === null || points.length < 3) return false
  const start = points[0]
  const reach = CLOSE_SCREEN_DISTANCE / scale
  if (distance(points[points.length - 1], start) > reach) return false
  return points.some((point) => distance(point, start) > 2 * reach)
}

/** Every other point, keeping each stroke's first and the last one, with `starts` moved along. */
export function thinStrokes(points: readonly Point[], starts: readonly number[]): { points: Point[]; starts: number[] } {
  const isStart = new Set(starts)
  const newIndex = new Map<number, number>()
  const kept: Point[] = []
  points.forEach((point, index) => {
    if (index % 2 !== 0 && !isStart.has(index) && index !== points.length - 1) return
    newIndex.set(index, kept.length)
    kept.push(point)
  })
  return { points: kept, starts: starts.map((start) => newIndex.get(start)!) }
}

/** The outline without its last stroke. */
export function withoutLastStroke(points: readonly Point[], starts: readonly number[]): { points: Point[]; starts: number[] } {
  if (starts.length === 0) return { points: [], starts: [] }
  const last = starts[starts.length - 1]
  return { points: points.slice(0, last), starts: starts.slice(0, -1) }
}
