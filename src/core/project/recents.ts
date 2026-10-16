import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { writeFileAtomic } from '../io/writeFileAtomic'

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

  constructor(private readonly file: string) {}

  async list(): Promise<RecentProject[]> {
    try {
      return z.array(RecentSchema).parse(JSON.parse(await readFile(this.file, 'utf8')))
    } catch {
      // Missing or unreadable: start fresh rather than block the start screen.
      return []
    }
  }

  touch(entry: RecentProject): Promise<void> {
    return this.change((items) =>
      [entry, ...items.filter((item) => item.projectDir !== entry.projectDir)].slice(0, MAX_RECENTS),
    )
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
