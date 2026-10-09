import type { Settings } from '../settings/schema'
import { roundPoint } from './geojson'
import { boundingBox, clipToImage, translate } from './geometry'
import { fillPolygon } from './raster'
import type { AnnotationObject, Point } from './types'

// Annotation files for other tools: one clean FeatureCollection per image
// that if-analysis and QuPath read. Only what they use, so no prompts or
// timestamps. Objects are numbered 1, 2, … in index order, as if-analysis
// numbers features by their order. Pure.

export type ExportOptions = {
  coordinates: Settings['export']['annotationCoordinates']
  /** The image's metadata fields (e.g. sample, roi), copied onto every feature. */
  fields: Record<string, string>
  /** The property holding the object's number: the export's object column. */
  objectProperty: string
}

export type ExportCollection = {
  type: 'FeatureCollection'
  features: {
    type: 'Feature'
    id: number
    geometry: { type: 'Polygon'; coordinates: Point[][] }
    properties: Record<string, unknown>
  }[]
}

/**
 * The folder one export creates, from its local start time (no colons:
 * Finder shows them as slashes), e.g. annotations-2026-10-09-143205.
 */
export function exportFolderName(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  return `annotations-${day}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`
}

export function toExportCollection(objects: readonly AnnotationObject[], options: ExportOptions): ExportCollection {
  // Stored outlines put pixel x at [x, x + 1); centre coordinates put it at x.
  const shift = options.coordinates === 'centres' ? -0.5 : 0
  return {
    type: 'FeatureCollection',
    features: inIndexOrder(objects).map((object, order) => ({
      type: 'Feature',
      id: order + 1,
      geometry: { type: 'Polygon', coordinates: [exportRing(object.points, shift)] },
      properties: {
        objectType: 'annotation',
        classification: { name: object.class },
        ...options.fields,
        [options.objectProperty]: order + 1,
      },
    })),
  }
}

/**
 * What if-analysis would refuse, by exported number: objects that cover no
 * pixel, and objects sharing pixels (possible with overlap "allow").
 * Pixel-centre rule, as both rasterise.
 */
export function exportProblems(objects: readonly AnnotationObject[]): string[] {
  const sorted = inIndexOrder(objects)
  if (sorted.length === 0) return []
  const all = boundingBox(sorted.flatMap((object) => object.points))
  const left = Math.floor(all.minX)
  const top = Math.floor(all.minY)
  const width = Math.ceil(all.maxX) - left
  /** Exported number of the first object covering each pixel, 0 for none. */
  const owner = new Int32Array(width * (Math.ceil(all.maxY) - top))
  const problems: string[] = []
  sorted.forEach((object, order) => {
    const number = order + 1
    // Rasterised over its own bounds; whole-pixel offsets keep centres aligned.
    const box = boundingBox(object.points)
    const x0 = Math.floor(box.minX)
    const y0 = Math.floor(box.minY)
    const boxWidth = Math.ceil(box.maxX) - x0
    const boxHeight = Math.ceil(box.maxY) - y0
    const inside = new Uint8Array(Math.max(0, boxWidth * boxHeight))
    fillPolygon(inside, boxWidth, boxHeight, translate(object.points, -x0, -y0))
    let covered = 0
    const shared = new Set<number>()
    for (let index = 0; index < inside.length; index++) {
      if (!inside[index]) continue
      covered += 1
      const pixel = (Math.floor(index / boxWidth) + y0 - top) * width + (index % boxWidth) + x0 - left
      if (owner[pixel]) shared.add(owner[pixel])
      else owner[pixel] = number
    }
    if (covered === 0) problems.push(`object ${number} covers no pixels`)
    for (const other of shared) problems.push(`objects ${other} and ${number} share pixels`)
  })
  return problems
}

function inIndexOrder(objects: readonly AnnotationObject[]): AnnotationObject[] {
  return [...objects].sort((a, b) => a.index - b.index)
}

/** Only the top and left sides can be crossed: the shift moves outlines up and left. */
const NO_FAR_SIDES = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY }

/** A closed ring, shifted, kept at 0 or above and rounded as files store it. */
function exportRing(points: readonly Point[], shift: number): Point[] {
  // if-analysis accepts coordinates from 0 to the image's extent, so an
  // outline on the top or left edge is cut at 0. Cut, not clamped: clamping
  // vertices tilts their edges and can flip pixels next to the border.
  // skimage still counts the border pixels whose centres the cut runs through.
  const ring: Point[] = []
  for (const point of clipToImage(translate(points, shift, shift), NO_FAR_SIDES).map(roundPoint)) {
    const previous = ring[ring.length - 1]
    if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) ring.push(point)
  }
  const [first, last] = [ring[0], ring[ring.length - 1]]
  if (ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop()
  return [...ring, ring[0]]
}
