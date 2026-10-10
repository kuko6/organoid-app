import type { Thresholds } from '../../core/measurement/thresholds'
import type { ProjectFile } from '../../core/project/projectFile'
import type { Settings } from '../../core/settings/schema'
import { CONVERSIONS } from '../wizard/measurementOptions'

// What changing an existing project's settings does to the work already in
// it, said before saving: thresholds keep the old conversion's values and
// scope, renamed channels carry their thresholds and display along, and a
// new grouping can rename or drop images (whose annotations and statuses
// follow their names). Pure.

type ThresholdSettings = Settings['measurement']['thresholds']

export function settingsChangeNotes(before: Settings, after: Settings, thresholds: Thresholds): string[] {
  if (Object.keys(thresholds).length === 0) return []
  const notes: string[] = []
  const from = before.measurement
  const to = after.measurement
  if (from.conversion !== to.conversion) {
    notes.push(
      `Your thresholds were set on ${conversionName(from.conversion)} values. With ${conversionName(to.conversion)} ` +
        'the same numbers mean a different brightness: check them in the measurement panel.',
    )
  }
  if (from.thresholds.scope !== to.thresholds.scope || from.thresholds.field !== to.thresholds.field) {
    notes.push(
      to.thresholds.scope === 'none'
        ? 'Thresholds will be off. The values you set stay saved.'
        : `Your thresholds are stored ${scopeWords(from.thresholds)}; ${scopeWords(to.thresholds)} they aren't used, ` +
            'so set new ones in the measurement panel. The old ones stay saved and come back if you switch back.',
    )
  }
  return notes
}

function conversionName(conversion: Settings['measurement']['conversion']): string {
  return CONVERSIONS.find((option) => option.value === conversion)?.name ?? conversion
}

function scopeWords(thresholds: ThresholdSettings): string {
  if (thresholds.scope === 'global') return 'for all images'
  if (thresholds.scope === 'field') return `per ${thresholds.field}`
  return thresholds.scope === 'image' ? 'per image' : 'nowhere'
}

/**
 * Channel renames made while editing: original label -> current label.
 * Renaming a renamed channel again keeps its original label as the key, and
 * renaming it back drops the entry.
 */
export type ChannelRenames = Readonly<Record<string, string>>

export function trackRename(renames: ChannelRenames, from: string, to: string): ChannelRenames {
  const original = Object.keys(renames).find((label) => renames[label] === from) ?? from
  const { [original]: _previous, ...rest } = renames
  return original === to ? rest : { ...rest, [original]: to }
}

/** Thresholds and display state moved to the channels' new labels (both are keyed by label). */
export function renameChannelState(
  file: Pick<ProjectFile, 'thresholds' | 'display'>,
  renames: ChannelRenames,
): Pick<ProjectFile, 'thresholds' | 'display'> {
  const rename = <T,>(record: Readonly<Record<string, T>>) =>
    Object.fromEntries(Object.entries(record).map(([label, value]) => [renames[label] ?? label, value]))
  return {
    thresholds: Object.fromEntries(Object.entries(file.thresholds).map(([key, channels]) => [key, rename(channels)])),
    display: rename(file.display),
  }
}

/** What regrouping does to the image list, by image name (annotations and statuses follow names). */
export type RegroupingSummary = {
  kept: number
  added: string[]
  /** Images no longer in the project; their annotation files stay in the project folder. */
  removed: string[]
  /** The removed images that have objects or are marked done. */
  removedWithWork: string[]
}

export function regroupingSummary(
  before: readonly { name: string }[],
  after: readonly { name: string }[],
  work: { statuses: ProjectFile['statuses']; counts: Readonly<Record<string, number>> },
): RegroupingSummary {
  const names = new Set(after.map((image) => image.name))
  const previous = new Set(before.map((image) => image.name))
  const removed = [...previous].filter((name) => !names.has(name))
  return {
    kept: previous.size - removed.length,
    added: [...names].filter((name) => !previous.has(name)),
    removed,
    removedWithWork: removed.filter((name) => (work.counts[name] ?? 0) > 0 || work.statuses[name] === 'done'),
  }
}
