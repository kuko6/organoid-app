import { normalizePath } from '../grouping/groupFiles'
import type { Settings } from './schema'

// Editing the include/exclude rules (`settings.inputs`), and what each rule
// catches, for the wizard's Files step. Rules are regexes on the path below
// the data folder. Pure.

export type FilterList = 'include' | 'exclude'

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Rules that skip one file: the file itself, or any folder it is in (innermost first). */
export function skipRules(path: string): { label: string; rule: string }[] {
  const parts = normalizePath(path).split('/')
  const folders = parts.slice(0, -1).map((_, at) => parts.slice(0, at + 1).join('/'))
  return [
    { label: 'Skip this file', rule: `^${escapeRegex(parts.join('/'))}$` },
    ...folders.reverse().map((folder) => ({ label: `Skip the folder ${folder}/`, rule: `^${escapeRegex(folder)}/` })),
  ]
}

export function addRule(settings: Settings, list: FilterList, rule: string): Settings {
  const rules = settings.inputs[list]
  return rule === '' || rules.includes(rule) ? settings : withRules(settings, list, [...rules, rule])
}

/** Changes a rule as typed; an empty one stays until it is removed, so typing can start over. */
export function setRule(settings: Settings, list: FilterList, index: number, rule: string): Settings {
  return withRules(settings, list, settings.inputs[list].map((each, at) => (at === index ? rule : each)))
}

export function removeRule(settings: Settings, list: FilterList, index: number): Settings {
  return withRules(settings, list, settings.inputs[list].filter((_, at) => at !== index))
}

function withRules(settings: Settings, list: FilterList, rules: string[]): Settings {
  return { ...settings, inputs: { ...settings.inputs, [list]: rules } }
}

/**
 * How many files of the right type each rule matches; null for an empty rule
 * (which grouping ignores), NaN for one that isn't a valid regex.
 */
export function ruleCounts(paths: readonly string[], settings: Settings, list: FilterList): (number | null)[] {
  const extensions = settings.inputs.extensions.map((extension) => extension.toLowerCase())
  const typed = paths
    .map(normalizePath)
    .filter((path) => extensions.some((extension) => path.toLowerCase().endsWith(extension)))
  return settings.inputs[list].map((rule) => {
    if (rule === '') return null
    try {
      const regex = new RegExp(rule)
      return typed.filter((path) => regex.test(path)).length
    } catch {
      return Number.NaN
    }
  })
}
