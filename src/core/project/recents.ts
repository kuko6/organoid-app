import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { writeFileAtomic } from '../io/writeFileAtomic'

/** Projects kept outside the library; library projects are never dropped from the list. */
const MAX_RECENTS = 20

const RecentSchema = z.object({
  projectDir: z.string(),
  /** The image folder, which people know their projects by; older entries lack it. */
  dataRoot: z.string().optional(),
  name: z.string(),
  openedAt: z.string(),
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
})
export type RecentProject = z.infer<typeof RecentSchema>

/** A project on the start screen: from the recent list, or found in the library and not opened since. */
export type ListedProject = Omit<RecentProject, 'openedAt' | 'done' | 'total'> &
  Partial<Pick<RecentProject, 'openedAt' | 'done' | 'total'>> & {
    /** In the app's own project library (moved to the Trash, not just forgotten). */
    inLibrary: boolean
    /** Its folder no longer holds a project: moved, deleted, or on a drive that isn't connected. */
    missing?: boolean
  }

/**
 * The recent list followed by library projects missing from it (a project
 * created but never reopened after the list was lost), by name. Those have
 * no progress until opened, since counting needs a scan of the data folder.
 *
 * `present`: recent projects whose folder still holds one. A library project
 * that is gone was deleted (in Finder), so it leaves the list (`forget`);
 * any other stays, marked missing, since its drive may only be disconnected.
 */
export function listProjects(
  recent: readonly RecentProject[],
  library: readonly Pick<ListedProject, 'projectDir' | 'dataRoot' | 'name'>[],
  inLibrary: (projectDir: string) => boolean,
  present: ReadonlySet<string>,
): { projects: ListedProject[]; forget: string[] } {
  const listed = new Set(recent.map((entry) => path.resolve(entry.projectDir)))
  const found = library
    .filter((entry) => !listed.has(path.resolve(entry.projectDir)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const forget: string[] = []
  const projects: ListedProject[] = []
  for (const entry of recent) {
    const ours = inLibrary(entry.projectDir)
    if (present.has(entry.projectDir)) projects.push({ ...entry, inLibrary: ours })
    else if (ours) forget.push(entry.projectDir)
    else projects.push({ ...entry, inLibrary: false, missing: true })
  }
  return { projects: [...projects, ...found.map((entry) => ({ ...entry, inLibrary: true }))], forget }
}

/** Listed projects made from the images in `dataRoot` that can be opened. */
export function projectsOfData(projects: readonly ListedProject[], dataRoot: string): ListedProject[] {
  const root = path.resolve(dataRoot)
  return projects.filter(
    (entry) => !entry.missing && entry.dataRoot !== undefined && path.resolve(entry.dataRoot) === root,
  )
}

/** Done and total images as the rail counts them: statuses of the images the project has now. */
export function projectProgress(
  images: readonly { name: string }[],
  statuses: Readonly<Record<string, string>>,
): Pick<RecentProject, 'done' | 'total'> {
  return { done: images.filter((image) => statuses[image.name] === 'done').length, total: images.length }
}

export class RecentProjects {
  // Changes run one at a time: each reads the list and writes it whole.
  private changes: Promise<unknown> = Promise.resolve()

  /** `uncapped`: projects (the library's) that stay listed however many others are opened. */
  constructor(
    private readonly file: string,
    private readonly uncapped: (projectDir: string) => boolean = () => false,
  ) {}

  async list(): Promise<RecentProject[]> {
    try {
      return z.array(RecentSchema).parse(JSON.parse(await readFile(this.file, 'utf8')))
    } catch {
      // Missing or unreadable: start fresh rather than block the start screen.
      return []
    }
  }

  touch(entry: RecentProject): Promise<void> {
    return this.change((items) => {
      let capped = 0
      return [entry, ...items.filter((item) => item.projectDir !== entry.projectDir)].filter(
        (item) => this.uncapped(item.projectDir) || ++capped <= MAX_RECENTS,
      )
    })
  }

  /** New progress for a listed project (images marked done or not), keeping its place in the list. */
  progress(projectDir: string, progress: Pick<RecentProject, 'done' | 'total'>): Promise<void> {
    return this.change((items) => {
      const entry = items.find((item) => item.projectDir === projectDir)
      if (!entry || (entry.done === progress.done && entry.total === progress.total)) return null
      return items.map((item) => (item === entry ? { ...item, ...progress } : item))
    })
  }

  remove(projectDir: string): Promise<void> {
    return this.change((items) => items.filter((item) => item.projectDir !== projectDir))
  }

  /** Reads, changes (null: nothing to write) and saves the list, after any change before it. */
  private change(edit: (items: RecentProject[]) => RecentProject[] | null): Promise<void> {
    const next = this.changes.catch(() => {}).then(async () => {
      const edited = edit(await this.list())
      if (edited) await this.save(edited)
    })
    this.changes = next
    return next
  }

  private async save(items: RecentProject[]): Promise<void> {
    await writeFileAtomic(this.file, `${JSON.stringify(items, null, 2)}\n`)
  }
}
