import { z } from 'zod'
import { PromptsSchema } from '../segmentation/prompts'

// One outlined object (an organoid, spheroid, …) in one image. Node-free and
// validated with zod, because objects cross from the renderer to the core.

/** [x, y] in level-0 image pixels. */
export type Point = [number, number]

export const PointSchema = z.tuple([z.number().finite(), z.number().finite()])

export const ANNOTATION_SOURCES = ['freehand', 'polygon', 'prompt'] as const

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
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AnnotationObject = z.infer<typeof AnnotationObjectSchema>
export type AnnotationSource = AnnotationObject['source']
