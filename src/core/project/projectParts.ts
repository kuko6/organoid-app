import { z } from 'zod'
import { SettingsSchema } from '../settings/schema'

// The parts of project.json that change while a project is open, as schemas.
// Pure (no fs), so the protocol can check the page's requests with them and
// projectFile.ts builds the file's schema from the same pieces.

const ChannelDisplaySchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  visible: z.boolean().optional(),
  // Display window [low, high] shared by every image. Absent means the full
  // range of the pixel type, i.e. no contrast adjustment.
  contrast: z.tuple([z.number(), z.number()]).optional(),
})

// Channel label -> display state.
export const DisplaySchema = z.record(z.string(), ChannelDisplaySchema)
// Threshold scope value (e.g. patient "3", or "*" for global) -> channel -> cutoff.
export const ThresholdsSchema = z.record(z.string(), z.record(z.string(), z.number()))
// Image name -> status. Absent means untouched or in progress (derived from
// annotations); "done" is set by Done & next.
export const StatusesSchema = z.record(z.string(), z.enum(['done']))

/**
 * What the workspace changes while working. Each key present replaces that
 * whole value (e.g. the full `display` record); the rest of the file stays.
 * Nothing else can be patched: the data folder in particular is granted to
 * the core when a project is opened, so a request must not be able to move
 * it. Strict, so a key outside this list is refused, not silently dropped.
 *
 * `settings` may not change file grouping or channels (ProjectStore.update);
 * reconfigure does, and the project is opened again.
 *
 * The parts have no defaults here: an absent key must stay absent, or the
 * patch would reset what it doesn't mention.
 */
export const ProjectPatchSchema = z.strictObject({
  display: DisplaySchema.optional(),
  statuses: StatusesSchema.optional(),
  lastImage: z.string().optional(),
  thresholds: ThresholdsSchema.optional(),
  settings: SettingsSchema.optional(),
})
export type ProjectPatch = z.infer<typeof ProjectPatchSchema>

/** Settings that may group the files differently, with the thresholds and display moved to renamed channels. */
export const ReconfigurePatchSchema = z.strictObject({
  settings: SettingsSchema,
  thresholds: ThresholdsSchema,
  display: DisplaySchema,
})
export type ReconfigurePatch = z.infer<typeof ReconfigurePatchSchema>
