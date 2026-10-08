import { z } from 'zod'

// What the user gives a promptable model: points that are inside (positive)
// or outside (negative) the object, and optionally a box around it. In image
// pixels with the viewer's convention (pixel x spans [x, x + 1)). Node-free.

const Coordinate = z.number().finite()

export const PromptsSchema = z.object({
  points: z.array(z.object({ x: Coordinate, y: Coordinate, positive: z.boolean() })),
  /** [x0, y0, x1, y1], any corner order. */
  box: z.tuple([Coordinate, Coordinate, Coordinate, Coordinate]).nullable(),
})

export type Prompts = z.infer<typeof PromptsSchema>
export type PromptPoint = Prompts['points'][number]

export const NO_PROMPTS: Prompts = { points: [], box: null }

export function hasPrompts(prompts: Prompts): boolean {
  return prompts.points.length > 0 || prompts.box !== null
}
