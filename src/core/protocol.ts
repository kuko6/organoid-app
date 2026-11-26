import { z } from 'zod'
import { AnnotationObjectSchema, PointSchema, type AnnotationObject, type Point } from './annotations/types'
import type { LoadedImage } from './images/types'
import type { ImageMeasurement } from './measurement/measure'
import type { FoundObject } from './segmentation/findObjects'
import { PromptsSchema } from './segmentation/prompts'
import type { UnmetPoints } from './segmentation/samPrompts'
import type { ProjectFile } from './project/projectFile'
import type { ProjectExport } from './project/projectExport'
import type { OpenedProject } from './project/projectStore'
import { ProjectPatchSchema, ReconfigurePatchSchema, type ProjectPatch } from './project/projectParts'
import type { ListedProject } from './project/recents'
import type { Settings } from './settings/schema'
import type { SavedTemplates } from './settings/templateLibrary'

export type { FoundObject, ImageMeasurement, ListedProject, OpenedProject, ProjectExport, ProjectPatch, SavedTemplates }
export type { ReconfigurePatch } from './project/projectParts'

// Request/response contract between the renderer and the core utility process,
// carried over a MessagePort. Keeping it in one table means a future Rust
// core only has to implement these messages.
//
// Every request is checked against its schema below before its handler runs
// (coreProcess.ts), so a handler receives typed, validated params. This is a
// runtime import for the core only: the page imports this file for types.

/**
 * Model input slot -> channel label. Sent with each request (rather than read
 * from the saved settings) so a channel switch applies to the very next one.
 */
const SegmentationInputsSchema = z.record(z.string(), z.string())
export type SegmentationInputs = z.infer<typeof SegmentationInputsSchema>

const InImage = { projectDir: z.string(), imageId: z.string() }

/** The params of every method, by name. */
export const CoreParams = {
  /** `skip`: folders left out, e.g. a project stored inside its data folder (as opening it does). */
  scanFolder: z.object({ root: z.string(), skip: z.array(z.string()).optional() }),
  /**
   * Creates the project in a new folder named after it: in the app's project
   * library, or inside `parent` (chosen in a dialog) when it isn't null.
   * `settings` are validated as settings when the project is made.
   */
  createProject: z.object({ parent: z.string().nullable(), dataRoot: z.string(), name: z.string(), settings: z.unknown() }),
  openProject: z.object({ projectDir: z.string() }),
  /** The project must be open in this core; returns the saved file. */
  updateProject: z.object({ projectDir: z.string(), patch: ProjectPatchSchema }),
  /**
   * Saves settings that change file grouping or channels, with thresholds
   * and display moved to renamed channels, and opens the project again with
   * the new grouping. Its pending saves (annotations, patches) land first.
   * `dataRoot`: the images' new folder (chosen in a dialog), when they moved.
   */
  reconfigureProject: z.object({ projectDir: z.string(), patch: ReconfigurePatchSchema, dataRoot: z.string().optional() }),
  /**
   * Decodes every channel of one image. Pixel arrays are structured-cloned
   * over the port (~8 MB per 2k×2k 16-bit channel), once per image.
   */
  loadImage: z.object(InImage),
  /**
   * Encodes the image for the project's segmentation model in the background,
   * so the first prompt answers quickly. Errors repeat on `segment`.
   */
  prepareSegmentation: z.object({ ...InImage, inputs: SegmentationInputsSchema }),
  /**
   * An outline for the prompts (viewer coordinates), from the project's
   * model. `objects` are the image's committed outlines: with the overlap
   * rule "clip" the new outline stays out of them.
   */
  segment: z.object({
    ...InImage,
    inputs: SegmentationInputsSchema,
    prompts: PromptsSchema,
    objects: z.array(z.array(PointSchema)),
  }),
  /**
   * Outline all images, for one image: finds its objects on the model's
   * input channel and outlines each with the model, as
   * settings.segmentation.find says (segmentation/findObjects.ts). `inputs`
   * are Outline all images' own (find.inputs), not Auto-outline's. `objects`
   * are the image's outlines: pieces under them are left alone and, with the
   * overlap rule "clip", new outlines stay out of them. Saves nothing.
   */
  findObjects: z.object({
    ...InImage,
    inputs: SegmentationInputsSchema,
    objects: z.array(z.array(PointSchema)),
  }),
  /** The image's committed objects (none when it has no annotation file yet). */
  loadAnnotations: z.object(InImage),
  /** Replaces the image's annotation file with these objects. */
  saveAnnotations: z.object({ ...InImage, objects: z.array(AnnotationObjectSchema) }),
  /**
   * Measures these objects (the image's committed ones, as they will be
   * saved) the way the export does, from the image's working file when it
   * matches. Metrics and thresholds are applied by the caller.
   */
  measureObjects: z.object({ ...InImage, objects: z.array(AnnotationObjectSchema) }),
  /**
   * Exports into a new folder inside `parent` (chosen in a dialog): clean
   * annotation GeoJSON for other tools plus the measurement tables (CSV and
   * workbook), for `imageIds`, or with null for every image with objects or
   * marked done.
   */
  exportProject: z.object({ projectDir: z.string(), parent: z.string(), imageIds: z.array(z.string()).nullable() }),
  /**
   * Recently opened projects, then the library's others. The result's `home`
   * lets the start screen write paths below it as ~/…
   */
  listProjects: z.object({}),
  /** Projects made from this data folder (chosen in a dialog), including an old one saved inside it. */
  projectsForData: z.object({ dataRoot: z.string() }),
  /** Takes a project off the recent list; the folder stays on disk. */
  forgetRecent: z.object({ projectDir: z.string() }),
  /** The user's saved templates (the built-in ones ship with the renderer). */
  listTemplates: z.object({}),
  /** Saves settings as a template under their name, replacing a saved one of that name. */
  saveTemplate: z.object({ settings: z.unknown() }),
  /** Adds a shared template file (chosen in a dialog); a taken name gets a number. */
  importTemplate: z.object({ file: z.string() }),
  removeTemplate: z.object({ name: z.string() }),
  /** Writes settings as a template file to share (the path comes from a save dialog). */
  exportTemplate: z.object({ settings: z.unknown(), file: z.string() }),
}

type CoreResults = {
  scanFolder: { root: string; paths: string[] }
  createProject: OpenedProject
  openProject: OpenedProject
  updateProject: ProjectFile
  reconfigureProject: OpenedProject
  loadImage: LoadedImage
  prepareSegmentation: null
  segment: {
    points: Point[]
    score: number
    /** Clicks the outline doesn't honour (the closest outline is returned). */
    unmetPoints: UnmetPoints
  }
  findObjects: { objects: FoundObject[] }
  loadAnnotations: AnnotationObject[]
  saveAnnotations: null
  measureObjects: ImageMeasurement
  exportProject: ProjectExport
  listProjects: { home: string; projects: ListedProject[] }
  projectsForData: ListedProject[]
  forgetRecent: null
  listTemplates: SavedTemplates
  saveTemplate: Settings
  importTemplate: Settings
  removeTemplate: null
  exportTemplate: null
}

export type CoreMethods = {
  [M in keyof typeof CoreParams]: { params: z.infer<(typeof CoreParams)[M]>; result: CoreResults[M] }
}

export type CoreMethod = keyof CoreMethods

export type CoreRequest = {
  [M in CoreMethod]: { id: number; method: M; params: CoreMethods[M]['params'] }
}[CoreMethod]

export type CoreResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }

/** Main → core control messages on the utility process's parent port. */
export type CoreControlMessage =
  | { type: 'connect' } // carries a MessagePortMain for one renderer
  | { type: 'grant'; path: string } // a folder the user picked in a native dialog
  | { type: 'shutdown' } // the app quits: finish what the pages asked for, then exit
