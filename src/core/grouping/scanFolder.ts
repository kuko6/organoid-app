import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { DEFAULT_PROJECT_FOLDER } from '../project/constants'

// Folders a scan never descends into: hidden ones and project folders (which
// hold exports that may contain images of their own).
const SKIPPED_DIRECTORIES = new Set([DEFAULT_PROJECT_FOLDER])

/**
 * Relative paths ("/" separators) of every non-hidden file below `root`.
 * Filtering by extension and pattern is left to groupFiles so the wizard can
 * report what was ignored.
 */
export async function scanFolder(
  root: string,
  options: { skip?: readonly string[] } = {},
): Promise<string[]> {
  // A project stored inside its data folder under a custom name is skipped too.
  const skipped = new Set((options.skip ?? []).map((dir) => path.resolve(dir)))
  const found: string[] = []
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const child = relative ? `${relative}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        const absolute = path.resolve(root, child)
        if (!SKIPPED_DIRECTORIES.has(entry.name) && !skipped.has(absolute)) await walk(child)
      } else if (entry.isFile()) {
        found.push(child)
      }
    }
  }
  await walk('')
  return found
}
