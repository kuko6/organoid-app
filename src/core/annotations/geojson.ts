import { z } from 'zod'
import { PromptsSchema, type Prompts } from '../segmentation/prompts'
import { AnnotationObjectSchema, type AnnotationObject, type Point } from './types'

// Per-image annotation files: a GeoJSON FeatureCollection with one Polygon
// feature per object, in image-pixel coordinates, ordered by object index.
// That is the shape if-analysis reads (feature order gives object ids), and
// QuPath imports it too (`objectType`, `classification`). App-specific fields
// sit in `properties`; the file's own version is a foreign member.

export const ANNOTATION_FILE_VERSION = 1

/**
 * Stored coordinates keep two decimals (0.01 px). Full doubles carry ~13
 * meaningless digits and double the file size; 0.01 px is far below anything
 * that changes a rasterised mask. Measurements read the stored file, so they
 * see exactly these values.
 */
const COORDINATE_DECIMALS = 2
const COORDINATE_SCALE = 10 ** COORDINATE_DECIMALS

const round = (value: number) => Math.round(value * COORDINATE_SCALE) / COORDINATE_SCALE

/** Coordinates as files store them. */
export function roundPoint([x, y]: Point): Point {
  return [round(x), round(y)]
}

function roundPrompts(prompts: Prompts): Prompts {
  return {
    points: prompts.points.map((point) => ({ x: round(point.x), y: round(point.y), positive: point.positive })),
    box: prompts.box && [round(prompts.box[0]), round(prompts.box[1]), round(prompts.box[2]), round(prompts.box[3])],
  }
}

export type AnnotationFile = {
  type: 'FeatureCollection'
  organoidApp: { version: number; image: string }
  features: AnnotationFeature[]
}

type AnnotationFeature = {
  type: 'Feature'
  id: string
  geometry: { type: 'Polygon'; coordinates: Point[][] }
  properties: {
    objectType: 'annotation'
    classification: { name: string }
    index: number
    source: AnnotationObject['source']
    prompts?: Prompts
    doubtful?: true
    createdAt: string
    updatedAt: string
  }
}

export function toFeatureCollection(image: string, objects: readonly AnnotationObject[]): AnnotationFile {
  return {
    type: 'FeatureCollection',
    organoidApp: { version: ANNOTATION_FILE_VERSION, image },
    features: [...objects]
      .sort((a, b) => a.index - b.index)
      .map((object) => ({
        type: 'Feature',
        id: object.id,
        // GeoJSON rings are closed: the first point is repeated at the end.
        geometry: { type: 'Polygon', coordinates: [[...object.points, object.points[0]].map(roundPoint)] },
        properties: {
          objectType: 'annotation',
          classification: { name: object.class },
          index: object.index,
          source: object.source,
          ...(object.prompts ? { prompts: roundPrompts(object.prompts) } : {}),
          ...(object.doubtful ? { doubtful: true } : {}),
          createdAt: object.createdAt,
          updatedAt: object.updatedAt,
        },
      })),
  }
}

const FeatureSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  geometry: z.object({ type: z.string(), coordinates: z.unknown() }).nullable(),
  properties: z.record(z.string(), z.unknown()).nullable().optional(),
})

const FileSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(FeatureSchema),
})

const RingSchema = z.array(z.tuple([z.number().finite(), z.number().finite()]).rest(z.number())).min(4)

/**
 * Reads a FeatureCollection back into objects. Besides this app's own files
 * it accepts plain Polygon features (e.g. from if-analysis or QuPath):
 * missing fields get defaults, feature order gives missing indexes, and
 * holes are dropped because the editor handles one exterior ring.
 */
export function fromFeatureCollection(json: unknown, defaultClass: string): AnnotationObject[] {
  const file = FileSchema.parse(json)
  const now = new Date().toISOString()
  return file.features.map((feature, order) => {
    if (feature.geometry?.type !== 'Polygon') {
      throw new Error(`Feature ${order + 1}: only Polygon outlines are supported, not ${feature.geometry?.type ?? 'none'}`)
    }
    const [exterior] = z.array(RingSchema).min(1).parse(feature.geometry.coordinates)
    const properties = feature.properties ?? {}
    const classification = properties.classification as { name?: unknown } | undefined
    return AnnotationObjectSchema.parse({
      id: typeof feature.id === 'string' && feature.id ? feature.id : globalThis.crypto.randomUUID(),
      index: typeof properties.index === 'number' ? properties.index : order + 1,
      class: typeof classification?.name === 'string' ? classification.name : defaultClass,
      source: properties.source ?? 'polygon',
      // Prompts are provenance: keep them when valid, never fail a file over them.
      prompts: PromptsSchema.safeParse(properties.prompts).data,
      ...(properties.doubtful === true ? { doubtful: true } : {}),
      // Drop the closing point and any z values.
      points: exterior.slice(0, -1).map(([x, y]) => [x, y]),
      createdAt: typeof properties.createdAt === 'string' ? properties.createdAt : now,
      updatedAt: typeof properties.updatedAt === 'string' ? properties.updatedAt : now,
    })
  })
}
