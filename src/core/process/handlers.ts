import { homedir } from 'node:os'
import path from 'node:path'
import { roundPoint } from '../annotations/geojson'
import { scanFolder } from '../grouping/scanFolder'
import { imageSource } from '../images/imageSource'
import { loadImage } from '../images/loadImage'
import type { LoadedImage } from '../images/types'
import { ProjectMeasurements } from '../measurement/projectMeasurements'
import { exportProject } from '../project/projectExport'
import { LEGACY_PROJECT_FOLDER } from '../project/constants'
import { createProject, projectExists } from '../project/projectFile'
import { describeProject, type ProjectLibrary } from '../project/projectLibrary'
import type { ProjectStore } from '../project/projectStore'
import { listProjects, projectProgress, projectsOfData, type RecentProjects } from '../project/recents'
import type { CoreMethods } from '../protocol'
import type { SegmentationImage, Segmenter } from '../segmentation/segmenter'
import { loadSettings } from '../settings/schema'
import { writeTemplateFile, type TemplateLibrary } from '../settings/templateLibrary'
import { PromiseCache } from '../util/promiseCache'
import type { FolderAccess } from './folderAccess'

/** Decoded images kept in the core for segmentation (and repeated loads): ~30 MB each. */
const IMAGE_CACHE_SIZE = 2

export type Handlers = {
  [M in keyof CoreMethods]: (params: CoreMethods[M]['params']) => Promise<CoreMethods[M]['result']>
}

/** A decoded image as a model sees it: its planes for the model's slots, through `inputs` (slot → channel label). */
function modelImage(key: string, image: LoadedImage, inputs: Record<string, string>): SegmentationImage {
  return {
    key,
    width: image.width,
    height: image.height,
    planes: (slots) =>
      slots.map((slot) => {
        const label = inputs[slot]
        if (!label) throw new Error(`No channel is chosen for the model input "${slot}".`)
        const channel = image.channels.find((candidate) => candidate.label === label)
        if (!channel) throw new Error(`The model input channel "${label}" isn't in this image.`)
        return channel.data
      }),
  }
}

/** One handler per protocol method. Transport lives in coreProcess.ts. */
export function createHandlers(deps: {
  access: FolderAccess
  library: ProjectLibrary
  projects: ProjectStore
  recents: RecentProjects
  segmenter: Segmenter
  templates: TemplateLibrary
}): Handlers {
  const { access, library, projects, recents, segmenter, templates } = deps
  const images = new PromiseCache<LoadedImage>(IMAGE_CACHE_SIZE)

  /** The image decoded, cached by what its pixels come from (imageSource.ts), not just its id. */
  async function decode(projectDir: string, imageId: string): Promise<{ key: string; image: LoadedImage }> {
    const { dataRoot, image, settings } = projects.image(projectDir, imageId)
    const key = `${dataRoot}\n${imageId}\n${await imageSource(dataRoot, image, settings.channels)}`
    return { key, image: await images.get(key, () => loadImage(dataRoot, image, settings.channels)) }
  }
  const decodedImage = async (projectDir: string, imageId: string) => (await decode(projectDir, imageId)).image
  const measurements = new ProjectMeasurements(projects, decodedImage)

  /** The image as the project's model sees it, with channels mapped to model slots. */
  async function segmentationImage(projectDir: string, imageId: string, inputs: Record<string, string>) {
    const { model, smoothing, overlap } = projects.image(projectDir, imageId).settings.segmentation
    const { key, image } = await decode(projectDir, imageId)
    return { model, smoothing, overlap, request: modelImage(`${key}\n${JSON.stringify(inputs)}`, image, inputs) }
  }

  async function openProject(projectDir: string) {
    const opened = await projects.open(projectDir)
    // The project file names its data folder; opening the project grants it.
    if (opened.dataRoot) access.grant(opened.dataRoot)
    await recents.touch({
      projectDir: opened.projectDir,
      dataRoot: opened.dataRoot ?? undefined,
      name: opened.file.name,
      openedAt: new Date().toISOString(),
      ...projectProgress(opened.grouping?.images ?? [], opened.file.statuses),
    })
    return opened
  }

  async function listed() {
    const recent = await recents.list()
    const exist = await Promise.all(recent.map((entry) => projectExists(entry.projectDir)))
    const present = new Set(recent.filter((_, index) => exist[index]).map((entry) => entry.projectDir))
    const { projects, forget } = listProjects(
      recent,
      await library.list(),
      (projectDir) => library.contains(projectDir),
      present,
    )
    for (const projectDir of forget) await recents.remove(projectDir)
    return projects
  }

  return {
    async scanFolder({ root, skip }) {
      const resolved = await access.resolve(root)
      return { root: resolved, paths: await scanFolder(resolved, { skip }) }
    },
    async createProject({ parent, dataRoot, name, settings }) {
      const data = await access.resolve(dataRoot)
      const project = await library.newProjectDir(parent === null ? null : await access.resolve(parent), name)
      await createProject({ projectDir: project, dataRoot: data, name, settings: loadSettings(settings) })
      access.grant(project)
      return openProject(project)
    },
    async openProject({ projectDir }) {
      return openProject(await access.resolve(projectDir))
    },
    async updateProject({ projectDir, patch }) {
      const file = await projects.update(projectDir, patch)
      if (patch.statuses) {
        // The start screen's progress follows images marked done; failing that never fails the save.
        const project = projects.overview(projectDir)
        await recents.progress(project.projectDir, projectProgress(project.images, file.statuses)).catch(() => {})
      }
      return file
    },
    async reconfigureProject({ projectDir, patch, dataRoot }) {
      // Only a folder the person chose: opening the project grants it.
      const data = dataRoot === undefined ? undefined : await access.resolve(dataRoot)
      await projects.reconfigure(projectDir, patch, data)
      return openProject(projectDir)
    },
    async loadImage({ projectDir, imageId }) {
      return decodedImage(projectDir, imageId)
    },
    async prepareSegmentation({ projectDir, imageId, inputs }) {
      const { model, request } = await segmentationImage(projectDir, imageId, inputs)
      await segmenter.prepare(model, request)
      return null
    },
    async segment({ projectDir, imageId, inputs, prompts, objects }) {
      const { model, smoothing, overlap, request } = await segmentationImage(projectDir, imageId, inputs)
      // Only "clip" shapes the outline; "allow" keeps the model's outline.
      const avoid = overlap === 'clip' ? objects : []
      return segmenter.segment(model, request, prompts, { smoothing, avoid })
    },
    async findObjects({ projectDir, imageId, inputs, objects }) {
      const { dataRoot, image, settings } = projects.image(projectDir, imageId)
      const { model, smoothing, overlap, find } = settings.segmentation
      // Only the files of the channels the model sees (Outline all images'
      // own, settings.segmentation.find.inputs) and the one to compare with,
      // and not through the image cache: Outline all images goes through
      // every image, which would push out the one being worked on.
      const seen = new Set(Object.values(inputs))
      const files = image.files.filter((file) => file.channel === null || seen.has(file.channel))
      if (files.length === 0) throw new Error(`The model input channel "${[...seen].join('", "')}" isn't in this image.`)
      const compareFiles = image.files.filter(
        (file) => file.channel !== null && file.channel === find.compare && !seen.has(file.channel),
      )
      const loaded = await loadImage(dataRoot, { ...image, files: [...files, ...compareFiles] }, settings.channels)
      const request = modelImage(`${imageId}\n${JSON.stringify(inputs)}`, loaded, inputs)
      // An image without the compared channel is outlined from the model's channel alone.
      const compare = find.compare === null ? null : (loaded.channels.find((channel) => channel.label === find.compare)?.data ?? null)
      return { objects: await segmenter.findObjects(model, request, compare, { find, smoothing, overlap, objects }) }
    },
    async loadAnnotations({ projectDir, imageId }) {
      return projects.readAnnotations(projectDir, imageId)
    },
    async saveAnnotations({ projectDir, imageId, objects }) {
      await projects.writeAnnotations(projectDir, imageId, objects)
      measurements.scheduleRefresh(projectDir, imageId)
      return null
    },
    async measureObjects({ projectDir, imageId, objects }) {
      // Rounded as the annotation file stores them, so this is exactly what
      // the export measures (and the working file is reused after the save).
      const stored = objects.map((object) => ({ ...object, points: object.points.map(roundPoint) }))
      return measurements.measure(projectDir, imageId, stored)
    },
    async exportProject({ projectDir, parent, imageIds }) {
      return exportProject({ projects, measurements }, projectDir, await access.resolve(parent), imageIds)
    },
    async listProjects() {
      return { home: homedir(), projects: await listed() }
    },
    async projectsForData({ dataRoot }) {
      const root = await access.resolve(dataRoot)
      const found = projectsOfData(await listed(), root)
      const legacy = path.join(root, LEGACY_PROJECT_FOLDER)
      if (found.some((entry) => path.resolve(entry.projectDir) === legacy)) return found
      const old = await describeProject(legacy)
      return old ? [...found, { ...old, inLibrary: false }] : found
    },
    async forgetRecent({ projectDir }) {
      await recents.remove(projectDir)
      return null
    },
    async listTemplates() {
      return templates.list()
    },
    async saveTemplate({ settings }) {
      return templates.save(settings)
    },
    async importTemplate({ file }) {
      return templates.import(await access.resolve(file))
    },
    async removeTemplate({ name }) {
      await templates.remove(name)
      return null
    },
    async exportTemplate({ settings, file }) {
      await writeTemplateFile(await access.resolve(file), settings)
      return null
    },
  }
}
