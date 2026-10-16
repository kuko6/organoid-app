import { patternGroupNames, type Settings } from './schema'

// The export's columns as the settings lay them out: which ids the
// measurements table has and in what order, their export names, and the
// edits the wizard makes to `settings.export`. Pure.

/** Columns of the summary sheets only: how many images and objects each row covers. */
export const SUMMARY_COUNT_COLUMNS = ['n_images', 'n_objects'] as const

/**
 * Column ids of the measurements table: by default the image key fields,
 * object, channel, metrics, the other fields and the threshold (when the
 * settings use thresholds); `export.columnOrder` moves listed ones first.
 */
export function measurementColumnIds(settings: Settings): string[] {
  const fields = patternFields(settings)
  const key = settings.inputs.imageKey
  const defaults = [
    ...key,
    'object',
    'channel',
    ...settings.measurement.metrics,
    ...fields.filter((field) => !key.includes(field)),
    ...(settings.measurement.thresholds.scope === 'none' ? [] : ['threshold']),
  ]
  const listed = settings.export.columnOrder.filter((id) => defaults.includes(id))
  return [...listed, ...defaults.filter((id) => !listed.includes(id))]
}

/** A column's name in the export: its rename, else its id. */
export function columnName(settings: Settings, id: string): string {
  return settings.export.columns[id] ?? id
}

/**
 * Renames a column; a blank name or the id itself removes the rename. The
 * name is kept as typed (a field trims it once editing ends), so a space
 * can be typed mid-name.
 */
export function renameColumn(settings: Settings, id: string, name: string): Settings {
  const { [id]: _previous, ...columns } = settings.export.columns
  const keep = name.trim() !== '' && name !== id
  return { ...settings, export: { ...settings.export, columns: keep ? { ...columns, [id]: name } : columns } }
}

/**
 * Moves a measurements column one place earlier (-1) or later (+1). The
 * whole order is stored, so it stays as shown when columns are added later
 * (new ones follow it).
 */
export function moveColumn(settings: Settings, id: string, offset: -1 | 1): Settings {
  const order = measurementColumnIds(settings)
  const from = order.indexOf(id)
  const to = from + offset
  if (from < 0 || to < 0 || to >= order.length) return settings
  ;[order[from], order[to]] = [order[to], order[from]]
  return { ...settings, export: { ...settings.export, columnOrder: order } }
}

/**
 * Moves a measurements column to just before another one (`before`), or to
 * the end when `before` is null: where a dragged column header is dropped.
 */
export function placeColumn(settings: Settings, id: string, before: string | null): Settings {
  const order = measurementColumnIds(settings)
  if (!order.includes(id) || id === before || (before !== null && !order.includes(before))) return settings
  const rest = order.filter((each) => each !== id)
  const at = before === null ? rest.length : rest.indexOf(before)
  rest.splice(at, 0, id)
  if (rest.every((each, index) => each === order[index])) return settings
  return { ...settings, export: { ...settings.export, columnOrder: rest } }
}

/** Names used by more than one column of the measurements table or of the summaries. */
export function duplicateColumnNames(settings: Settings): string[] {
  const duplicates = (ids: readonly string[]) => {
    const names = ids.map((id) => columnName(settings, id))
    return names.filter((name, at) => names.indexOf(name) !== at)
  }
  const summaries = [...patternFields(settings), ...SUMMARY_COUNT_COLUMNS]
  return [...new Set([...duplicates(measurementColumnIds(settings)), ...duplicates(summaries)])]
}

/** The pattern's fields (named groups except the channel); none while the pattern is invalid. */
export function patternFields(settings: Settings): string[] {
  try {
    return patternGroupNames(settings.inputs.pattern).filter((name) => name !== 'channel')
  } catch {
    return []
  }
}
