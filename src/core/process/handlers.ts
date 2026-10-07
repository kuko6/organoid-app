import { z } from 'zod'
import { AnnotationObjectSchema } from '../annotations/types'
import { scanFolder } from '../grouping/scanFolder'
import { loadImage } from '../images/loadImage'
import { createProject } from '../project/projectFile'
import type { ProjectStore } from '../project/projectStore'
import type { RecentProjects } from '../project/recents'
import type { CoreMethods } from '../protocol'
import { loadSettings } from '../settings/schema'
import type { FolderAccess } from './folderAccess'

export type Handlers = {
  [M in keyof CoreMethods]: (params: CoreMethods[M]['params']) => Promise<CoreMethods[M]['result']>
}

/** One handler per protocol method. Transport lives in coreProcess.ts. */
export function createHandlers(deps: {
  access: FolderAccess
  projects: ProjectStore
  recents: RecentProjects
}): Handlers {
  const { access, projects, recents } = deps

  async function openProject(projectDir: string) {
    const opened = await projects.open(projectDir)
    // The project file names its data folder; opening the project grants it.
    if (opened.dataRoot) access.grant(opened.dataRoot)
    await recents.touch({
      projectDir: opened.projectDir,
      name: opened.file.name,
      openedAt: new Date().toISOString(),
      done: Object.keys(opened.file.statuses).length,
      total: opened.grouping?.images.length ?? 0,
    })
    return opened
  }

  return {
    async scanFolder({ root }) {
      const resolved = await access.resolve(root)
      return { root: resolved, paths: await scanFolder(resolved) }
    },
    async createProject({ projectDir, dataRoot, name, settings }) {
      const data = await access.resolve(dataRoot)
      const project = await access.resolve(projectDir)
      await createProject({ projectDir: project, dataRoot: data, name, settings: loadSettings(settings) })
      access.grant(project)
      return openProject(project)
    },
    async openProject({ projectDir }) {
      return openProject(await access.resolve(projectDir))
    },
    async updateProject({ projectDir, patch }) {
      return projects.update(projectDir, patch)
    },
    async loadImage({ projectDir, imageId }) {
      const { dataRoot, image, settings } = projects.image(projectDir, imageId)
      return loadImage(dataRoot, image, settings.channels)
    },
    async loadAnnotations({ projectDir, imageId }) {
      return projects.readAnnotations(projectDir, imageId)
    },
    async saveAnnotations({ projectDir, imageId, objects }) {
      // Objects come from the renderer: validate before they reach disk.
      await projects.writeAnnotations(projectDir, imageId, z.array(AnnotationObjectSchema).parse(objects))
      return null
    },
    async listRecent() {
      return recents.list()
    },
    async forgetRecent({ projectDir }) {
      await recents.remove(projectDir)
      return null
    },
  }
}
