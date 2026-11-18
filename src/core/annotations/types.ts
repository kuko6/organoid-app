import { z } from 'zod'
import { PromptsSchema } from '../segmentation/prompts'

// One outlined object (an organoid, spheroid, …) in one image. Node-free and
// validated with zod, because objects cross from the renderer to the core.

/** [x, y] in level-0 image pixels. */
export type Point = [number, number]

export const PointSchema = z.tuple([z.number().finite(), z.number().finite()])

/** Drawn by hand, outlined by the model from clicks, or found by Outline all images ("auto"). */
export const ANNOTATION_SOURCES = ['freehand', 'polygon', 'prompt', 'auto'] as const

export const AnnotationObjectSchema = z.object({
  /** Stable identity (UUID), kept across edits and exports. */
  id: z.string().min(1),
  /** The number people see ("#3"): one more than the image's highest index at commit. */
  index: z.number().int().positive(),
  /** Object class from the project's settings (`segmentation.classes`). */
  class: z.string().min(1),
  /** How the outline was made. */
  source: z.enum(ANNOTATION_SOURCES),
  /** Exterior ring, not closed (the first point is not repeated). */
  points: z.array(PointSchema).min(3),
  /** The prompts a model outline came from (kept for training data). */
  prompts: PromptsSchema.optional(),
  /**
   * Outline all images wasn't sure of this outline (it disagrees with where
   * the object seemed to be): the image list marks the image until the
   * outline is changed or the image is marked done.
   */
  doubtful: z.literal(true).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AnnotationObject = z.infer<typeof AnnotationObjectSchema>
export type AnnotationSource = AnnotationObject['source']
