import { readsChannels } from '../measurement/metrics'
import { measuredChannels } from './channelRules'
import { sampleFieldNames } from './samples'
import { patternGroupNames, type Settings } from './schema'

// The export's columns as the settings lay them out: which ids the
// measurements table has and in what order, their export names, and the
// edits the wizard makes to `settings.export`. Pure.

/** Columns of the summary sheets only: how many images and objects each row covers. */
export const SUMMARY_COUNT_COLUMNS = ['n_images', 'n_objects'] as const

/**
 * Whether the measurements table has a row per object and measured channel
 * (with channel and threshold columns), or a row per object: when no
 * channel is measured or every metric is the object's own (area only).
 */
export function rowsPerChannel(settings: Settings): boolean {
  return measuredChannels(settings).length > 0 && readsChannels(settings.measurement.metrics)
}

/**
 * Every column the measurements table can have, hidden ones included: by
 * default the image key fields, object, channel, metrics, the other fields
 * and the threshold (when the settings use thresholds; channel and threshold
 * only with rows per channel); `export.columnOrder` moves listed ones first.
 */
export function columnLayout(settings: Settings): string[] {
  const fields = settingsFields(settings)
  const key = settings.inputs.imageKey
  const perChannel = rowsPerChannel(settings)
  const defaults = [
    ...key,
    'object',
    ...(perChannel ? ['channel'] : []),
    ...settings.measurement.metrics,
    ...fields.filter((field) => !key.includes(field)),
    ...(perChannel && settings.measurement.thresholds.scope !== 'none' ? ['threshold'] : []),
  ]
  const listed = settings.export.columnOrder.filter((id) => defaults.includes(id))
  return [...listed, ...defaults.filter((id) => !listed.includes(id))]
}

/** Column ids of the measurements table, in order: the layout without `export.hidden`. */
export function measurementColumnIds(settings: Settings): string[] {
  return columnLayout(settings).filter((id) => !settings.export.hidden.includes(id))
}

/** Columns left out of the measurements table that could be shown again, in layout order. */
export function hiddenColumnIds(settings: Settings): string[] {
  return columnLayout(settings).filter((id) => settings.export.hidden.includes(id))
}

/**
 * Leaves a column out of the measurements table. Metrics are not hidden:
 * removing one takes it out of `measurement.metrics` (`toggleMetric`), so
 * nothing measures it.
 */
export function hideColumn(settings: Settings, id: string): Settings {
  if (settings.export.hidden.includes(id) || (settings.measurement.metrics as readonly string[]).includes(id)) {
    return settings
  }
  return { ...settings, export: { ...settings.export, hidden: [...settings.export.hidden, id] } }
}

/** Puts a hidden column back where the layout keeps it. */
export function showColumn(settings: Settings, id: string): Settings {
  if (!settings.export.hidden.includes(id)) return settings
  return { ...settings, export: { ...settings.export, hidden: settings.export.hidden.filter((each) => each !== id) } }
}

/** A column's name in the export: its rename, else its id. */
export function columnName(settings: Settings, id: string): string {
  return settings.export.columns[id] ?? defaultColumnName(id)
}

/**
 * Export names that differ from the column's id when it isn't renamed: the
 * object's number reads as an id ("object_id"), whatever the objects are.
 */
const DEFAULT_COLUMN_NAMES: Partial<Record<string, string>> = { object: 'object_id' }

/** A column's export name when the settings don't rename it. */
export function defaultColumnName(id: string): string {
  return DEFAULT_COLUMN_NAMES[id] ?? id
}

/**
 * Renames a column; a blank name or the id itself removes the rename. The
 * name is kept as typed (a field trims it once editing ends), so a space
 * can be typed mid-name.
 */
export function renameColumn(settings: Settings, id: string, name: string): Settings {
  const { [id]: _previous, ...columns } = settings.export.columns
  const keep = name.trim() !== '' && name !== defaultColumnName(id)
  return { ...settings, export: { ...settings.export, columns: keep ? { ...columns, [id]: name } : columns } }
}

/**
 * Moves a measurements column one place earlier (-1) or later (+1) among
 * the shown ones. The whole layout is stored, hidden columns included, so
 * it stays as shown when columns are added or shown again later (new ones
 * follow it, hidden ones come back where they were).
 */
export function moveColumn(settings: Settings, id: string, offset: -1 | 1): Settings {
  const shown = measurementColumnIds(settings)
  const from = shown.indexOf(id)
  const to = from + offset
  if (from < 0 || to < 0 || to >= shown.length) return settings
  const order = columnLayout(settings)
  const [a, b] = [order.indexOf(shown[from]), order.indexOf(shown[to])]
  ;[order[a], order[b]] = [order[b], order[a]]
  return { ...settings, export: { ...settings.export, columnOrder: order } }
}

/**
 * Moves a measurements column to just before another one (`before`), or to
 * the end when `before` is null: where a dragged column header is dropped.
 */
export function placeColumn(settings: Settings, id: string, before: string | null): Settings {
  const shown = measurementColumnIds(settings)
  if (!shown.includes(id) || id === before || (before !== null && !shown.includes(before))) return settings
  const order = columnLayout(settings)
  const rest = order.filter((each) => each !== id)
  const at = before === null ? rest.length : rest.indexOf(before)
  rest.splice(at, 0, id)
  if (rest.every((each, index) => each === order[index])) return settings
  return { ...settings, export: { ...settings.export, columnOrder: rest } }
}

/**
 * Removed columns that tell rows apart: the image key fields, object, and
 * channel when more than one channel is measured. Without them two rows
 * of the table can look the same.
 */
export function hiddenRowKeys(settings: Settings): string[] {
  const severalChannels = rowsPerChannel(settings) && measuredChannels(settings).length > 1
  const keys = [...settings.inputs.imageKey, 'object', ...(severalChannels ? ['channel'] : [])]
  return hiddenColumnIds(settings).filter((id) => keys.includes(id))
}

/** Names used by more than one column of the measurements table or of the summaries. */
export function duplicateColumnNames(settings: Settings): string[] {
  const duplicates = (ids: readonly string[]) => {
    const names = ids.map((id) => columnName(settings, id))
    return names.filter((name, at) => names.indexOf(name) !== at)
  }
  const summaries = [...settingsFields(settings), ...SUMMARY_COUNT_COLUMNS]
  return [...new Set([...duplicates(measurementColumnIds(settings)), ...duplicates(summaries)])]
}

/**
 * Every field an image has: the pattern's, then the sample fields. What
 * thresholds, summary sheets, columns and the image list can follow.
 */
export function settingsFields(settings: Settings): string[] {
  return [...patternFields(settings), ...sampleFieldNames(settings.samples)]
}

/** The pattern's fields (named groups except the channel); none while the pattern is invalid. */
export function patternFields(settings: Settings): string[] {
  try {
    return patternGroupNames(settings.inputs.pattern).filter((name) => name !== 'channel')
  } catch {
    return []
  }
}
