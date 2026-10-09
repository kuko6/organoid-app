import type { Point } from './types'

// Polygons to pixels: a pixel belongs to an outline when its centre
// (x + 0.5, y + 0.5 in viewer coordinates) lies inside it, the rule
// skimage.draw.polygon applies with integer centres. Even-odd, like
// pointInPolygon, so both agree pixel for pixel. Pure.

/** Sets every pixel of `target` (row-major, `width` wide) whose centre lies inside the ring to 1. */
export function fillPolygon(target: Uint8Array, width: number, height: number, ring: readonly Point[]): void {
  if (ring.length < 3) return
  let minY = Infinity
  let maxY = -Infinity
  for (const [, y] of ring) {
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const crossings: number[] = []
  const firstRow = Math.max(0, Math.ceil(minY - 0.5))
  const lastRow = Math.min(height - 1, Math.floor(maxY - 0.5))
  for (let row = firstRow; row <= lastRow; row++) {
    const centreY = row + 0.5
    crossings.length = 0
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > centreY !== yj > centreY) crossings.push(((xj - xi) * (centreY - yi)) / (yj - yi) + xi)
    }
    crossings.sort((a, b) => a - b)
    // Inside between each pair of crossings: from <= centre < to.
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const from = Math.max(0, Math.ceil(crossings[index] - 0.5))
      const to = Math.min(width, Math.ceil(crossings[index + 1] - 0.5))
      if (to > from) target.fill(1, row * width + from, row * width + to)
    }
  }
}

/** The pixels covered by any of the rings, as a row-major 0/1 mask. */
export function rasterise(rings: readonly (readonly Point[])[], width: number, height: number): Uint8Array {
  const target = new Uint8Array(width * height)
  for (const ring of rings) fillPolygon(target, width, height, ring)
  return target
}
