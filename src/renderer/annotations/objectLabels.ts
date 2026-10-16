import type { Point } from '../../core/annotations/types'

// Object numbers drawn on the outlines while the Measurements panel is open,
// numbered like its rows and the export (index order). Pure.

export type ObjectLabel = { id: string; text: string; position: Point; selected: boolean }

/**
 * Where an outline's number sits: on its top-right-most vertex (largest
 * x - y; image y grows downwards), on the edge and clear of the inside.
 */
export function labelAnchor(points: readonly Point[]): Point {
  let best = points[0]
  for (const point of points) if (point[0] - point[1] > best[0] - best[1]) best = point
  return best
}

export function objectLabels(
  objects: readonly { id: string; points: readonly Point[] }[],
  selectedId: string | null,
): ObjectLabel[] {
  return objects
    .map((object, at) => ({ object, number: at + 1 }))
    .filter(({ object }) => object.points.length > 0)
    .map(({ object, number }) => ({
      id: object.id,
      text: String(number),
      position: labelAnchor(object.points),
      selected: object.id === selectedId,
    }))
}
