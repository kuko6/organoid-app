// Names people type turned into file and folder names. Pure and Node-free, so
// the UI can show the name the core will pick.

/** `name` in lowercase with dashes, or `fallback` when nothing of it is left. */
export function fileStem(name: string, fallback: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback
}

/**
 * `<stem><ext>`, or `<stem>-2<ext>`, `<stem>-3<ext>`, … when it is taken.
 * Compared ignoring case, as macOS (and Windows) file names are.
 */
export function uniqueFileName(stem: string, taken: readonly string[], ext = ''): string {
  const used = new Set(taken.map((file) => file.toLowerCase()))
  for (let n = 1; ; n++) {
    const file = n === 1 ? `${stem}${ext}` : `${stem}-${n}${ext}`
    if (!used.has(file.toLowerCase())) return file
  }
}
