import path from 'node:path'
import { groupFiles, type GroupedImage, type GroupingResult } from '../grouping/groupFiles'
import { scanFolder } from '../grouping/scanFolder'
import type { Settings } from '../settings/schema'
import { ProjectFileSchema, readProject, saveProject, type ProjectFile } from './projectFile'

export type OpenedProject = {
  projectDir: string
  /** Null when the data folder has moved and must be located again. */
  dataRoot: string | null
  file: ProjectFile
  grouping: GroupingResult | null
}

/**
 * The parts of project.json the workspace changes while working. Each key
 * present replaces that whole value (e.g. the full `display` record).
 */
export type ProjectPatch = Partial<Pick<ProjectFile, 'display' | 'statuses' | 'lastImage' | 'thresholds'>>

type OpenProject = OpenedProject & {
  images: Map<string, GroupedImage>
  /** Saves run one after another so an older state never lands last. */
  saving: Promise<void>
}

/** Projects opened in this core process, keyed by their resolved folder. */
export class ProjectStore {
  private readonly projects = new Map<string, OpenProject>()

  /** Reads project.json and groups the data folder's files with its settings. */
  async open(projectDir: string): Promise<OpenedProject> {
    const dir = path.resolve(projectDir)
    // Reopening right after closing must see the workspace's last save.
    await this.projects.get(dir)?.saving.catch(() => {})
    const { file, dataRoot } = await readProject(dir)
    const grouping = dataRoot
      ? groupFiles(await scanFolder(dataRoot, { skip: [dir] }), file.settings)
      : null
    this.projects.set(dir, {
      projectDir: dir,
      dataRoot,
      file,
      grouping,
      images: new Map((grouping?.images ?? []).map((image) => [image.id, image])),
      saving: Promise.resolve(),
    })
    return { projectDir: dir, dataRoot, file, grouping }
  }

  /** The files and settings needed to decode one image of an open project. */
  image(projectDir: string, imageId: string): { dataRoot: string; image: GroupedImage; settings: Settings } {
    const project = this.get(projectDir)
    if (!project.dataRoot) throw new Error("The project's data folder can't be found.")
    const image = project.images.get(imageId)
    if (!image) throw new Error('This image is no longer part of the project.')
    return { dataRoot: project.dataRoot, image, settings: project.file.settings }
  }

  /** Applies a patch, validates the result and saves it atomically. */
  async update(projectDir: string, patch: ProjectPatch): Promise<ProjectFile> {
    const project = this.get(projectDir)
    const next = ProjectFileSchema.parse({ ...project.file, ...patch })
    project.file = next
    project.saving = project.saving
      .catch(() => {}) // A failed save is reported to its caller; later saves still run.
      .then(() => saveProject(project.projectDir, next))
    await project.saving
    return next
  }

  private get(projectDir: string): OpenProject {
    const project = this.projects.get(path.resolve(projectDir))
    if (!project) throw new Error('Open the project first.')
    return project
  }
}
