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

export class RecentProjects {
  constructor(private readonly file: string) {}

  async list(): Promise<RecentProject[]> {
    try {
      return z.array(RecentSchema).parse(JSON.parse(await readFile(this.file, 'utf8')))
    } catch {
      // Missing or unreadable: start fresh rather than block the start screen.
      return []
    }
  }

  async touch(entry: RecentProject): Promise<void> {
    const others = (await this.list()).filter((item) => item.projectDir !== entry.projectDir)
    await this.save([entry, ...others].slice(0, MAX_RECENTS))
  }

  async remove(projectDir: string): Promise<void> {
    await this.save((await this.list()).filter((item) => item.projectDir !== projectDir))
  }

  private async save(items: RecentProject[]): Promise<void> {
    await writeFileAtomic(this.file, `${JSON.stringify(items, null, 2)}\n`)
  }
}
