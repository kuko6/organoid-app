import path from 'node:path'
import { AnnotationFiles } from '../annotations/annotationFiles'
import type { AnnotationObject } from '../annotations/types'
import { fileNameClashes, groupFiles, type GroupedImage, type GroupingResult } from '../grouping/groupFiles'
import { scanFolder } from '../grouping/scanFolder'
import { changesGrouping } from '../settings/edit'
import type { Settings } from '../settings/schema'
import { SerialTasks } from '../util/serialTasks'
import { dataFolderOf, ProjectFileSchema, readProject, saveProject, type ProjectFile } from './projectFile'
import type { ProjectPatch, ReconfigurePatch } from './projectParts'

export type OpenedProject = {
  projectDir: string
  /** Null when the data folder has moved and must be located again. */
  dataRoot: string | null
  file: ProjectFile
  grouping: GroupingResult | null
  /** Committed object count per image name, for images that have an annotation file. */
  annotationCounts: Record<string, number>
  /** Names of the images with an outline Outline all images wasn't sure of. */
  doubtfulImages: string[]
}

type OpenProject = OpenedProject & {
  images: Map<string, GroupedImage>
  /** Images whose names give one file name, by id: the other images' names. */
  clashes: Map<string, string[]>
}

/** Projects opened in this core process, keyed by their resolved folder. */
export class ProjectStore {
  private readonly projects = new Map<string, OpenProject>()
  // Kept across reopening a project, so a pending annotation write is still
  // awaited by the next read.
  private readonly annotationFiles = new Map<string, AnnotationFiles>()
  /** Saves of each project.json, by project folder; kept across reopening like the annotation files. */
  private readonly saves = new SerialTasks()

  /** Reads project.json and groups the data folder's files with its settings. */
  async open(projectDir: string): Promise<OpenedProject> {
    const dir = path.resolve(projectDir)
    // Reopening right after closing must see the workspace's last save.
    await this.saves.settled(dir)
    const { file, dataRoot } = await readProject(dir)
    const grouping = dataRoot
      ? groupFiles(await scanFolder(dataRoot, { skip: [dir] }), file.settings)
      : null
    const clashes = new Map<string, string[]>()
    for (const clash of fileNameClashes(grouping?.images ?? [])) {
      for (const image of clash) {
        clashes.set(image.id, clash.filter((other) => other !== image).map((other) => other.name))
      }
    }
    // A shared file's count would show on every image that shares it.
    const { counts: annotationCounts, doubtful: doubtfulImages } = await this.files(dir).tally(
      (grouping?.images ?? []).filter((image) => !clashes.has(image.id)).map((image) => image.name),
      defaultClass(file.settings),
    )
    this.projects.set(dir, {
      projectDir: dir,
      dataRoot,
      file,
      grouping,
      annotationCounts,
      doubtfulImages,
      images: new Map((grouping?.images ?? []).map((image) => [image.id, image])),
      clashes,
    })
    return { projectDir: dir, dataRoot, file, grouping, annotationCounts, doubtfulImages }
  }

  /** The files and settings needed to decode one image of an open project. */
  image(projectDir: string, imageId: string): { dataRoot: string; image: GroupedImage; settings: Settings } {
    const project = this.get(projectDir)
    if (!project.dataRoot) throw new Error("The project's data folder can't be found.")
    return { dataRoot: project.dataRoot, image: this.groupedImage(project, imageId), settings: project.file.settings }
  }

  /**
   * The name the image's own files (annotations/, measurements/) go by.
   * Throws for an image whose name gives another image's file name: reading
   * or writing would mix up the two images' objects. Projects created or
   * regrouped in the app can't have such names; a project file edited by
   * hand, or files added to the data folder later, can.
   */
  storageName(projectDir: string, imageId: string): string {
    const project = this.get(projectDir)
    const image = this.groupedImage(project, imageId)
    const others = project.clashes.get(imageId)
    if (others) {
      throw new Error(
        `"${image.name}" gives the same file name as ${others.map((name) => `"${name}"`).join(', ')}, ` +
          'so their annotations would overwrite each other. Change the image name in the project settings ' +
          '(Files → images) so it tells these images apart.',
      )
    }
    return image.name
  }

  async readAnnotations(projectDir: string, imageId: string): Promise<AnnotationObject[]> {
    const project = this.get(projectDir)
    return this.files(project.projectDir).read(this.storageName(projectDir, imageId), defaultClass(project.file.settings))
  }

  async writeAnnotations(projectDir: string, imageId: string, objects: readonly AnnotationObject[]): Promise<void> {
    const project = this.get(projectDir)
    await this.files(project.projectDir).write(this.storageName(projectDir, imageId), objects)
  }

  /** An open project's file and images, in grouping order. */
  overview(projectDir: string): { projectDir: string; file: ProjectFile; images: GroupedImage[] } {
    const project = this.get(projectDir)
    return { projectDir: project.projectDir, file: project.file, images: [...project.images.values()] }
  }

  /** Saves the workspace's changes to project.json; returns the saved file. */
  async update(projectDir: string, patch: ProjectPatch): Promise<ProjectFile> {
    const project = this.get(projectDir)
    if (patch.settings && changesGrouping(project.file.settings, patch.settings)) {
      // The open project's image list was grouped with the old settings.
      throw new Error('Changing file grouping or channels needs the project settings, not the workspace.')
    }
    return this.save(project, patch)
  }

  /**
   * Saves settings that may group the files differently (the project
   * settings dialog), with the thresholds and display carried over to
   * renamed channels, and, when the images have moved, their new folder
   * (`dataRoot`, already checked by the caller: it is granted on opening).
   * Open the project again afterwards: its image list is the old grouping's.
   */
  async reconfigure(projectDir: string, patch: ReconfigurePatch, dataRoot?: string): Promise<void> {
    const project = this.get(projectDir)
    await this.save(project, dataRoot === undefined ? patch : { ...patch, dataFolder: dataFolderOf(project.projectDir, dataRoot) })
  }

  /** Applies a patch, validates the result and saves it atomically, after the saves before it. */
  private async save(project: OpenProject, patch: ProjectPatch | Partial<ProjectFile>): Promise<ProjectFile> {
    const next = ProjectFileSchema.parse({ ...project.file, ...patch })
    project.file = next
    await this.saves.run(project.projectDir, () => saveProject(project.projectDir, next))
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

/** Objects read from files without a class get the project's first class. */
function defaultClass(settings: Settings): string {
  return settings.segmentation.classes[0]
}
