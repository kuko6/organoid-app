import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { SettingsSchema, type Settings } from '../settings/schema'
import { writeFileAtomic } from '../io/writeFileAtomic'
import { PROJECT_FILE } from './constants'

// project.json: one data folder plus everything done to it. Annotations live
// beside it in annotations/<image>.geojson (added with the annotation tools).
// The folder is in the app's library (projectLibrary.ts) or one the person chose.
export const PROJECT_VERSION = 1
export { LEGACY_PROJECT_FOLDER, PROJECT_FILE } from './constants'

const DisplaySchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  visible: z.boolean().optional(),
  // Display window [low, high] shared by every image. Absent means the full
  // range of the pixel type, i.e. no contrast adjustment.
  contrast: z.tuple([z.number(), z.number()]).optional(),
})

export const ProjectFileSchema = z.object({
  version: z.literal(PROJECT_VERSION),
  name: z.string().min(1),
  createdAt: z.string(),
  // Both forms are kept: the relative path survives moving the project and
  // data together (e.g. to another disk), the absolute one survives moving
  // only the project folder.
  dataFolder: z.object({ relative: z.string(), absolute: z.string() }),
  // A copy of the template, so later template edits never change this project.
  settings: SettingsSchema,
  // Threshold scope value (e.g. patient "3", or "*" for global) -> channel -> cutoff.
  thresholds: z.record(z.string(), z.record(z.string(), z.number())).default({}),
  // Channel label -> display state.
  display: z.record(z.string(), DisplaySchema).default({}),
  // Image name -> status. Absent means untouched or in progress (derived from
  // annotations); "done" is set by Done & next.
  statuses: z.record(z.string(), z.enum(['done'])).default({}),
  lastImage: z.string().optional(),
})

export type ProjectFile = z.infer<typeof ProjectFileSchema>

async function exists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

export function projectFilePath(projectDir: string): string {
  return path.join(projectDir, PROJECT_FILE)
}

/** Whether the folder still holds a project (it may have been deleted, moved or be on a disconnected drive). */
export function projectExists(projectDir: string): Promise<boolean> {
  return exists(projectFilePath(projectDir))
}

export async function createProject(args: {
  projectDir: string
  dataRoot: string
  name: string
  settings: Settings
}): Promise<ProjectFile> {
  const projectDir = path.resolve(args.projectDir)
  const dataRoot = path.resolve(args.dataRoot)
  if (await exists(projectFilePath(projectDir))) {
    throw new Error(`A project already exists in ${projectDir}. Open it instead.`)
  }
  const file = ProjectFileSchema.parse({
    version: PROJECT_VERSION,
    name: args.name,
    createdAt: new Date().toISOString(),
    dataFolder: { relative: path.relative(projectDir, dataRoot) || '.', absolute: dataRoot },
    settings: args.settings,
  })
  await saveProject(projectDir, file)
  return file
}

export async function saveProject(projectDir: string, file: ProjectFile): Promise<void> {
  await writeFileAtomic(projectFilePath(projectDir), `${JSON.stringify(file, null, 2)}\n`)
}

export async function readProject(projectDir: string): Promise<{
  file: ProjectFile
  /** Null when the data folder can't be found ("Locate data…"). */
  dataRoot: string | null
}> {
  const raw = await readFile(projectFilePath(projectDir), 'utf8')
  const file = ProjectFileSchema.parse(JSON.parse(raw))
  return { file, dataRoot: await resolveDataRoot(projectDir, file) }
}

export async function resolveDataRoot(
  projectDir: string,
  file: ProjectFile,
): Promise<string | null> {
  const candidates = [
    path.resolve(projectDir, file.dataFolder.relative),
    file.dataFolder.absolute,
  ]
  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate
  }
  return null
}
