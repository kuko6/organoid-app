import { readdir, readFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import { writeFileAtomic } from '../project/writeFileAtomic'
import { loadSettings, type Settings } from './schema'
import { BUILT_IN_TEMPLATE_NAMES, isBuiltInName, templateFileName, uniqueTemplateName } from './templateNames'

// The user's saved templates: one settings JSON per file in the app's data
// folder, the same shape as the built-in ones and as a shared template file.
// A template is known by its name (shown in the wizard and kept in projects
// made from it); file names are only storage.

export type SavedTemplates = {
  templates: Settings[]
  /** Files in the folder that aren't valid templates (left alone, never overwritten). */
  broken: { file: string; problem: string }[]
}

export class TemplateLibrary {
  constructor(private readonly dir: string) {}

  async list(): Promise<SavedTemplates> {
    const { entries, broken } = await this.read()
    return { templates: entries.map((entry) => entry.settings), broken }
  }

  /** Saves settings under their name, replacing a saved template of that name. */
  async save(json: unknown): Promise<Settings> {
    const settings = loadSettings(json)
    if (isBuiltInName(settings.name)) {
      throw new Error(`"${settings.name}" is a built-in template. Choose another name.`)
    }
    const { entries, taken } = await this.read()
    const file = entries.find((entry) => entry.settings.name === settings.name)?.file ?? templateFileName(settings.name, taken)
    await writeTemplateFile(path.join(this.dir, file), settings)
    return settings
  }

  /**
   * Adds a shared template file. One that shares a name with a built-in or
   * saved template gets a numbered name instead of replacing it.
   */
  async import(file: string): Promise<Settings> {
    const settings = await readTemplateFile(file)
    const { entries } = await this.read()
    const name = uniqueTemplateName(settings.name, [...BUILT_IN_TEMPLATE_NAMES, ...entries.map((entry) => entry.settings.name)])
    return this.save({ ...settings, name })
  }

  async remove(name: string): Promise<void> {
    const entry = (await this.read()).entries.find((each) => each.settings.name === name)
    if (entry) await unlink(path.join(this.dir, entry.file))
  }

  private async read() {
    let files: string[]
    try {
      files = (await readdir(this.dir)).filter((file) => file.endsWith('.json'))
    } catch {
      files = [] // Nothing saved yet.
    }
    const entries: { file: string; settings: Settings }[] = []
    const broken: SavedTemplates['broken'] = []
    for (const file of files.sort()) {
      try {
        entries.push({ file, settings: await readTemplateFile(path.join(this.dir, file)) })
      } catch (error) {
        broken.push({ file, problem: error instanceof Error ? error.message : String(error) })
      }
    }
    entries.sort((a, b) => a.settings.name.localeCompare(b.settings.name))
    return { entries, broken, taken: files }
  }
}

/** Reads and validates a template file (older settings versions are migrated). */
export async function readTemplateFile(file: string): Promise<Settings> {
  let json: unknown
  try {
    json = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    throw new Error(`${path.basename(file)} isn't a template file (it can't be read as JSON).`)
  }
  try {
    return loadSettings(json)
  } catch {
    throw new Error(`${path.basename(file)} isn't a valid template (it may be from a newer version of the app).`)
  }
}

export async function writeTemplateFile(file: string, json: unknown): Promise<void> {
  await writeFileAtomic(file, `${JSON.stringify(loadSettings(json), null, 2)}\n`)
}
