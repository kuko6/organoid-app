import { mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileStem, uniqueFileName } from '../util/fileNames'
import { readProject } from './projectFile'

// The app's own project library, <userData>/projects/<name>/: where new
// projects go unless the person picks a folder, so their data folders stay
// as they were. Each project is an ordinary project folder (project.json,
// annotations/, measurements/); folder names are only storage, the name
// shown is the one in project.json.

export type FoundProject = { projectDir: string; dataRoot?: string; name: string }

export class ProjectLibrary {
  constructor(readonly dir: string) {}

  /** Whether `projectDir` is one of the library's projects (directly below it). */
  contains(projectDir: string): boolean {
    return path.dirname(path.resolve(projectDir)) === path.resolve(this.dir)
  }

  /**
   * A folder that doesn't exist yet for a project called `name`: in the
   * library, or in `parent` when the person chose one.
   */
  async newProjectDir(parent: string | null, name: string): Promise<string> {
    const base = parent ?? this.dir
    if (!parent) await mkdir(base, { recursive: true })
    return path.join(base, uniqueFileName(fileStem(name, 'project'), await readdir(base)))
  }

  /** The library's projects; folders without a readable project.json are left out. */
  async list(): Promise<FoundProject[]> {
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch {
      return [] // Nothing created yet.
    }
    const found = await Promise.all(names.map((name) => describeProject(path.join(this.dir, name))))
    return found.filter((project) => project !== null)
  }
}

/** A project folder's name and data folder, or null if it doesn't hold a readable project. */
export async function describeProject(projectDir: string): Promise<FoundProject | null> {
  try {
    const { file, dataRoot } = await readProject(projectDir)
    return { projectDir, dataRoot: dataRoot ?? file.dataFolder.absolute, name: file.name }
  } catch {
    return null
  }
}
