import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { AnnotationFiles, annotationFileName } from '../annotations/annotationFiles'
import { exportFolderName, exportProblems, toExportCollection } from '../annotations/export'
import type { AnnotationObject } from '../annotations/types'
import { groupFiles, type GroupedImage, type GroupingResult } from '../grouping/groupFiles'
import { scanFolder } from '../grouping/scanFolder'
import type { Settings } from '../settings/schema'
import { ProjectFileSchema, readProject, saveProject, type ProjectFile } from './projectFile'
import { writeFileAtomic } from './writeFileAtomic'

export type OpenedProject = {
  projectDir: string
  /** Null when the data folder has moved and must be located again. */
  dataRoot: string | null
  file: ProjectFile
  grouping: GroupingResult | null
  /** Committed object count per image name, for images that have an annotation file. */
  annotationCounts: Record<string, number>
}

/**
 * The parts of project.json the workspace changes while working. Each key
 * present replaces that whole value (e.g. the full `display` record).
 * `settings` may not change file grouping or channels (see update()).
 */
export type ProjectPatch = Partial<Pick<ProjectFile, 'display' | 'statuses' | 'lastImage' | 'thresholds' | 'settings'>>

export type AnnotationExport = {
  /** The folder the export created. */
  folder: string
  /** Files written, one per image. */
  images: number
  objects: number
  /** Exported images not marked done: other tools will take them as finished. */
  notDone: string[]
  /** What if-analysis would refuse, as "<image>: <problem>". */
  problems: string[]
}

type OpenProject = OpenedProject & {
  images: Map<string, GroupedImage>
  /** Saves run one after another so an older state never lands last. */
  saving: Promise<void>
}

/** Projects opened in this core process, keyed by their resolved folder. */
export class ProjectStore {
  private readonly projects = new Map<string, OpenProject>()
  // Kept across reopening a project, so a pending annotation write is still
  // awaited by the next read.
  private readonly annotationFiles = new Map<string, AnnotationFiles>()

  /** Reads project.json and groups the data folder's files with its settings. */
  async open(projectDir: string): Promise<OpenedProject> {
    const dir = path.resolve(projectDir)
    // Reopening right after closing must see the workspace's last save.
    await this.projects.get(dir)?.saving.catch(() => {})
    const { file, dataRoot } = await readProject(dir)
    const grouping = dataRoot
      ? groupFiles(await scanFolder(dataRoot, { skip: [dir] }), file.settings)
      : null
    const annotationCounts = await this.files(dir).counts(
      (grouping?.images ?? []).map((image) => image.name),
      defaultClass(file.settings),
    )
    this.projects.set(dir, {
      projectDir: dir,
      dataRoot,
      file,
      grouping,
      annotationCounts,
      images: new Map((grouping?.images ?? []).map((image) => [image.id, image])),
      saving: Promise.resolve(),
    })
    return { projectDir: dir, dataRoot, file, grouping, annotationCounts }
  }

  /** The files and settings needed to decode one image of an open project. */
  image(projectDir: string, imageId: string): { dataRoot: string; image: GroupedImage; settings: Settings } {
    const project = this.get(projectDir)
    if (!project.dataRoot) throw new Error("The project's data folder can't be found.")
    return { dataRoot: project.dataRoot, image: this.groupedImage(project, imageId), settings: project.file.settings }
  }

  async readAnnotations(projectDir: string, imageId: string): Promise<AnnotationObject[]> {
    const project = this.get(projectDir)
    const image = this.groupedImage(project, imageId)
    return this.files(project.projectDir).read(image.name, defaultClass(project.file.settings))
  }

  async writeAnnotations(projectDir: string, imageId: string, objects: readonly AnnotationObject[]): Promise<void> {
    const project = this.get(projectDir)
    const image = this.groupedImage(project, imageId)
    await this.files(project.projectDir).write(image.name, objects)
  }

  /**
   * Writes clean annotation files (annotations/export.ts), named like the
   * project's own, into a new dated folder inside `parent`, so exports never
   * mix with each other or other files. Listed images are always written;
   * with null, every image with objects or marked done is (an empty file
   * tells if-analysis the image was reviewed and has none).
   */
  async exportAnnotations(projectDir: string, parent: string, imageIds: readonly string[] | null): Promise<AnnotationExport> {
    const project = this.get(projectDir)
    const { settings, statuses } = project.file
    const folder = await createFolder(parent, exportFolderName(new Date()))
    const images = imageIds ? imageIds.map((id) => this.groupedImage(project, id)) : [...project.images.values()]
    const files = this.files(project.projectDir)
    const result: AnnotationExport = { folder, images: 0, objects: 0, notDone: [], problems: [] }
    for (const image of images) {
      const objects = await files.read(image.name, defaultClass(settings))
      const done = statuses[image.name] === 'done'
      if (!imageIds && objects.length === 0 && !done) continue
      const collection = toExportCollection(objects, {
        coordinates: settings.export.annotationCoordinates,
        fields: image.fields,
        objectProperty: settings.export.columns.object ?? 'object',
      })
      await writeFileAtomic(path.join(folder, annotationFileName(image.name)), `${JSON.stringify(collection)}\n`)
      result.images += 1
      result.objects += objects.length
      if (!done) result.notDone.push(image.name)
      result.problems.push(...exportProblems(objects).map((problem) => `${image.name}: ${problem}`))
    }
    return result
  }

  /** Applies a patch, validates the result and saves it atomically. */
  async update(projectDir: string, patch: ProjectPatch): Promise<ProjectFile> {
    const project = this.get(projectDir)
    if (patch.settings && changesGrouping(project.file.settings, patch.settings)) {
      // The open project's image list was grouped with the old settings.
      throw new Error('Changing file grouping or channels needs the project settings, not the workspace.')
    }
    const next = ProjectFileSchema.parse({ ...project.file, ...patch })
    project.file = next
    project.saving = project.saving
      .catch(() => {}) // A failed save is reported to its caller; later saves still run.
      .then(() => saveProject(project.projectDir, next))
    await project.saving
    return next
  }

  private groupedImage(project: OpenProject, imageId: string): GroupedImage {
    const image = project.images.get(imageId)
    if (!image) throw new Error('This image is no longer part of the project.')
    return image
  }

  private files(projectDir: string): AnnotationFiles {
    let files = this.annotationFiles.get(projectDir)
    if (!files) {
      files = new AnnotationFiles(projectDir)
      this.annotationFiles.set(projectDir, files)
    }
    return files
  }

  private get(projectDir: string): OpenProject {
    const project = this.projects.get(path.resolve(projectDir))
    if (!project) throw new Error('Open the project first.')
    return project
  }
}

/** Creates `name` inside `parent`, or `name-2`, `name-3`, … when it exists. */
async function createFolder(parent: string, name: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const folder = path.join(parent, attempt === 1 ? name : `${name}-${attempt}`)
    try {
      await mkdir(folder)
      return folder
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}

/** Whether new settings would group the data folder's files differently. */
function changesGrouping(before: Settings, after: Settings): boolean {
  return (
    JSON.stringify(before.inputs) !== JSON.stringify(after.inputs) ||
    JSON.stringify(before.channels) !== JSON.stringify(after.channels)
  )
}

/** Objects read from files without a class get the project's first class. */
function defaultClass(settings: Settings): string {
  return settings.segmentation.classes[0]
}
