import type { AnnotationObject } from './annotations/types'
import type { Point } from './annotations/types'
import type { LoadedImage } from './images/types'
import type { ImageMeasurement } from './measurement/measure'
import type { Prompts } from './segmentation/prompts'
import type { ProjectFile } from './project/projectFile'
import type { ProjectExport } from './project/projectExport'
import type { OpenedProject, ProjectPatch } from './project/projectStore'
import type { ListedProject } from './project/recents'
import type { Settings } from './settings/schema'
import type { SavedTemplates } from './settings/templateLibrary'

export type { ImageMeasurement, ListedProject, OpenedProject, ProjectExport, ProjectPatch, SavedTemplates }

// Request/response contract between the renderer and the core utility process,
// carried over a MessagePort. Keeping it in one typed table means a future
// Rust core only has to implement these messages.

export type CoreMethods = {
  /** `skip`: folders left out, e.g. a project stored inside its data folder (as opening it does). */
  scanFolder: { params: { root: string; skip?: string[] }; result: { root: string; paths: string[] } }
  /**
   * Creates the project in a new folder named after it: in the app's project
   * library, or inside `parent` (chosen in a dialog) when it isn't null.
   */
  createProject: {
    params: { parent: string | null; dataRoot: string; name: string; settings: unknown }
    result: OpenedProject
  }
  openProject: { params: { projectDir: string }; result: OpenedProject }
  /** The project must be open in this core; returns the saved file. */
  updateProject: { params: { projectDir: string; patch: ProjectPatch }; result: ProjectFile }
  /**
   * Saves settings that change file grouping or channels, with thresholds
   * and display moved to renamed channels, and opens the project again with
   * the new grouping. Its pending saves (annotations, patches) land first.
   */
  reconfigureProject: {
    params: { projectDir: string; patch: Pick<ProjectFile, 'settings' | 'thresholds' | 'display'> }
    result: OpenedProject
  }
  /**
   * Decodes every channel of one image. Pixel arrays are structured-cloned
   * over the port (~8 MB per 2k×2k 16-bit channel), once per image.
   */
  loadImage: { params: { projectDir: string; imageId: string }; result: LoadedImage }
  /**
   * Encodes the image for the project's segmentation model in the background,
   * so the first prompt answers quickly. Errors repeat on `segment`.
   */
  prepareSegmentation: { params: { projectDir: string; imageId: string; inputs: SegmentationInputs }; result: null }
  /**
   * An outline for the prompts (viewer coordinates), from the project's
   * model. `objects` are the image's committed outlines: with the overlap
   * rule "clip" the new outline stays out of them.
   */
  segment: {
    params: { projectDir: string; imageId: string; inputs: SegmentationInputs; prompts: Prompts; objects: Point[][] }
    /** `ignoredPoints`: prompts the outline doesn't honour (the closest outline is returned). */
    result: { points: Point[]; score: number; ignoredPoints: number }
  }
  /** The image's committed objects (none when it has no annotation file yet). */
  loadAnnotations: { params: { projectDir: string; imageId: string }; result: AnnotationObject[] }
  /** Replaces the image's annotation file with these objects. */
  saveAnnotations: {
    params: { projectDir: string; imageId: string; objects: AnnotationObject[] }
    result: null
  }
  /**
   * Measures these objects (the image's committed ones, as they will be
   * saved) the way the export does, from the image's working file when it
   * matches. Metrics and thresholds are applied by the caller.
   */
  measureObjects: {
    params: { projectDir: string; imageId: string; objects: AnnotationObject[] }
    result: ImageMeasurement
  }
  /**
   * Exports into a new folder inside `parent` (chosen in a dialog): clean
   * annotation GeoJSON for other tools plus the measurement tables (CSV and
   * workbook), for `imageIds`, or with null for every image with objects or
   * marked done.
   */
  exportProject: {
    params: { projectDir: string; parent: string; imageIds: string[] | null }
    result: ProjectExport
  }
  /**
   * Recently opened projects, then the library's others. `home` lets the
   * start screen write paths below it as ~/…
   */
  listProjects: { params: Record<string, never>; result: { home: string; projects: ListedProject[] } }
  /** Projects made from this data folder (chosen in a dialog), including an old one saved inside it. */
  projectsForData: { params: { dataRoot: string }; result: ListedProject[] }
  /** Takes a project off the recent list; the folder stays on disk. */
  forgetRecent: { params: { projectDir: string }; result: null }
  /** The user's saved templates (the built-in ones ship with the renderer). */
  listTemplates: { params: Record<string, never>; result: SavedTemplates }
  /** Saves settings as a template under their name, replacing a saved one of that name. */
  saveTemplate: { params: { settings: unknown }; result: Settings }
  /** Adds a shared template file (chosen in a dialog); a taken name gets a number. */
  importTemplate: { params: { file: string }; result: Settings }
  removeTemplate: { params: { name: string }; result: null }
  /** Writes settings as a template file to share (the path comes from a save dialog). */
  exportTemplate: { params: { settings: unknown; file: string }; result: null }
}

/**
 * Model input slot -> channel label. Sent with each request (rather than read
 * from the saved settings) so a channel switch applies to the very next one.
 */
export type SegmentationInputs = Record<string, string>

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
