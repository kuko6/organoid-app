import path from 'node:path'

/**
 * The core reads only below folders (or exactly the files) the user chose in
 * a native dialog, data folders of projects it opened, and (via `knownRoots`)
 * projects in the recent list. A renderer bug therefore can't turn the core into a reader for
 * arbitrary paths.
 */
export class FolderAccess {
  private readonly granted = new Set<string>()

  constructor(private readonly knownRoots: () => Promise<string[]>) {}

  grant(folder: string): void {
    this.granted.add(path.resolve(folder))
  }

  /** Resolves `target`, or throws if it lies outside every allowed folder. */
  async resolve(target: string): Promise<string> {
    const resolved = path.resolve(target)
    if ([...this.granted].some((root) => isWithin(resolved, root))) return resolved
    if ((await this.knownRoots()).some((root) => isWithin(resolved, root))) return resolved
    throw new Error('Choose this folder in a dialog first.')
  }
}

function isWithin(child: string, root: string): boolean {
  const relative = path.relative(root, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}
