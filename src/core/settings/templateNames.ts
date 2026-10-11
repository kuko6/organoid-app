import { BUILT_IN_TEMPLATES } from './templates'

// Template names and file names, shared by the core's library and the UI. Pure.

export const BUILT_IN_TEMPLATE_NAMES: readonly string[] = BUILT_IN_TEMPLATES.map((template) => template.name)

export function isBuiltInName(name: string): boolean {
  return BUILT_IN_TEMPLATE_NAMES.includes(name.trim())
}

/** A file name for a new template: its name in lowercase with dashes, numbered when taken. */
export function templateFileName(name: string, taken: readonly string[] = []): string {
  const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template'
  const used = new Set(taken.map((file) => file.toLowerCase()))
  for (let n = 1; ; n++) {
    const file = n === 1 ? `${stem}.json` : `${stem}-${n}.json`
    if (!used.has(file)) return file
  }
}

/** `name`, or "name (2)", "name (3)", … when it is taken. */
export function uniqueTemplateName(name: string, taken: readonly string[]): string {
  const used = new Set(taken)
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${name} (${n})`
    if (!used.has(candidate)) return candidate
  }
}
