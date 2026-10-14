import type { RecentProject } from '../../core/project/recents'

/** A path as Finder people read it: below the home folder it starts with ~. */
export function shortPath(path: string, home: string): string {
  const base = home.replace(/\/+$/, '')
  if (!base) return path
  if (path === base) return '~'
  return path.startsWith(`${base}/`) ? `~${path.slice(base.length)}` : path
}

/** The folder a recent project is shown by: its images' folder, or the project's own for older entries. */
export function recentFolder(entry: RecentProject, home: string): string {
  return shortPath(entry.dataRoot ?? entry.projectDir, home)
}

/** Share of images done, 0-100, for the progress bar. */
export function donePercent(entry: Pick<RecentProject, 'done' | 'total'>): number {
  return entry.total > 0 ? Math.min(100, Math.round((entry.done / entry.total) * 100)) : 0
}
