import type { ListedProject } from '../../core/project/recents'

/** A path as Finder people read it: below the home folder it starts with ~. */
export function shortPath(path: string, home: string): string {
  const base = home.replace(/\/+$/, '')
  if (!base) return path
  if (path === base) return '~'
  return path.startsWith(`${base}/`) ? `~${path.slice(base.length)}` : path
}

/** The folder a recent project is shown by: its images' folder, or the project's own for older entries. */
export function recentFolder(entry: Pick<ListedProject, 'projectDir' | 'dataRoot'>, home: string): string {
  return shortPath(entry.dataRoot ?? entry.projectDir, home)
}

/** Done and total images, or null for a library project not opened since its listing was lost. */
export function projectProgress(entry: Pick<ListedProject, 'done' | 'total'>): { done: number; total: number } | null {
  return entry.done === undefined || entry.total === undefined ? null : { done: entry.done, total: entry.total }
}

/** Share of images done, 0-100, for the progress bar. */
export function donePercent(entry: { done: number; total: number }): number {
  return entry.total > 0 ? Math.min(100, Math.round((entry.done / entry.total) * 100)) : 0
}

/**
 * How a row is taken off the start screen. A library project would come back
 * if only forgotten (the library is listed too), so it goes to the Trash
 * (asked first); any other project, or one that can't be found, only leaves
 * the list.
 */
export function rowRemoval(entry: Pick<ListedProject, 'name' | 'inLibrary' | 'missing'>): {
  kind: 'trash' | 'forget'
  title: string
  label: string
} {
  const label = `Remove ${entry.name} from the list`
  if (entry.missing) return { kind: 'forget', title: "Remove from the list (the project can't be found)", label }
  return entry.inLibrary
    ? { kind: 'trash', title: 'Move to Trash… (your image files stay)', label: `Move ${entry.name} to the Trash` }
    : { kind: 'forget', title: 'Remove from the list (the project stays on disk)', label }
}
