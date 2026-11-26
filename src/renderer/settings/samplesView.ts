import type { GroupedImage } from '../../core/grouping/groupFiles'
import { patternFields } from '../../core/settings/columns'
import {
  isLeftOut,
  knownKeys,
  parseWell,
  sampleValue,
  wellName,
  type SampleField,
  type Samples,
} from '../../core/settings/samples'
import type { Settings } from '../../core/settings/schema'

// What the Samples step shows: which field the samples are given for, the
// plate its values make (if they are wells), the values a field has with
// their colours and counts, plate maps pasted from Excel, and the step's
// summary. Pure.

/** Standard plates (SLAS): the smallest that holds every well is drawn. */
export const PLATES: readonly { wells: number; rows: number; columns: number }[] = [
  { wells: 6, rows: 2, columns: 3 },
  { wells: 12, rows: 3, columns: 4 },
  { wells: 24, rows: 4, columns: 6 },
  { wells: 48, rows: 6, columns: 8 },
  { wells: 96, rows: 8, columns: 12 },
  { wells: 384, rows: 16, columns: 24 },
  { wells: 1536, rows: 32, columns: 48 },
]

/** How many value colours the design system has (`--value-1` … `--value-6`). */
export const VALUE_COLOURS = 6

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

type Image = Pick<GroupedImage, 'fields'>

/** The distinct values a field has across the images, in natural order. */
export function keyValues(images: readonly Image[], key: string): string[] {
  const values = new Set<string>()
  for (const image of images) {
    const value = image.fields[key]
    if (value !== undefined && value !== '') values.add(value)
  }
  return [...values].sort(collator.compare)
}

/**
 * The field samples are given for when none is chosen yet: the first field
 * of the file names whose values are all wells, else the first field that
 * identifies an image.
 */
export function defaultSampleKey(settings: Settings, images: readonly Image[]): string | null {
  const fields = patternFields(settings)
  const wells = fields.find((field) => plateFor(keyValues(images, field)) !== null)
  return wells ?? settings.inputs.imageKey[0] ?? fields[0] ?? null
}

/** The key in use: the chosen one, else the default. */
export function sampleKey(settings: Settings, images: readonly Image[]): string | null {
  const chosen = settings.samples.key
  return chosen !== null && patternFields(settings).includes(chosen) ? chosen : defaultSampleKey(settings, images)
}

/** The smallest standard plate that holds every well; null when a value isn't a well (or there are none). */
export function plateFor(values: readonly string[]): { rows: number; columns: number } | null {
  if (values.length === 0) return null
  let rows = 0
  let columns = 0
  for (const value of values) {
    const well = parseWell(value)
    if (!well) return null
    rows = Math.max(rows, well.row)
    columns = Math.max(columns, well.column)
  }
  return PLATES.find((plate) => plate.rows >= rows && plate.columns >= columns) ?? { rows, columns }
}

/**
 * The plate's wells, row by row, each under the name the images use for it
 * ("A01" when the files say so), else its plain name ("A1").
 */
export function plateWells(plate: { rows: number; columns: number }, imageKeys: readonly string[]): string[][] {
  const named = new Map<string, string>()
  for (const key of imageKeys) {
    const well = parseWell(key)
    if (well) named.set(wellName(well.row, well.column), key)
  }
  return Array.from({ length: plate.rows }, (_, row) =>
    Array.from({ length: plate.columns }, (_, column) => {
      const name = wellName(row + 1, column + 1)
      return named.get(name) ?? name
    }),
  )
}

/** Every key value an edit must keep: the images', the plate's wells, and what the samples name. */
export function editorKeys(samples: Samples, imageKeys: readonly string[], plate: string[][] | null): string[] {
  const keys = [...imageKeys]
  for (const key of plate?.flat() ?? []) if (!keys.includes(key)) keys.push(key)
  return knownKeys(samples, keys)
}

export type ValueEntry = {
  value: string
  /** 1-based: `--value-1` … `--value-6`, then again from 1. */
  colour: number
  /** Images with this value that aren't left out. */
  count: number
  /** Listed in the settings (it can be removed); otherwise it comes from the well's row or column. */
  listed: boolean
}

/**
 * A field's values as the step lists them: the listed ones in order, then
 * the row or column ones the images have, each with its colour and how
 * many images (not left out) have it.
 */
export function fieldValues(field: SampleField, samples: Samples, imageKeys: readonly string[]): ValueEntry[] {
  const listed = field.values.map((each) => each.value)
  const derived: string[] = []
  const counts = new Map<string, number>()
  for (const key of imageKeys) {
    const value = sampleValue(field, key)
    if (value === undefined) continue
    if (!listed.includes(value) && !derived.includes(value)) derived.push(value)
    if (!leftOut(samples, key)) counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  derived.sort(collator.compare)
  return [...listed, ...derived].map((value, at) => ({
    value,
    colour: (at % VALUE_COLOURS) + 1,
    count: counts.get(value) ?? 0,
    listed: listed.includes(value),
  }))
}

/** Whether a key value is left out (by itself, as the samples' key). */
export function leftOut(samples: Samples, key: string): boolean {
  return samples.key !== null && isLeftOut(samples, { [samples.key]: key })
}

/** What one field gives the images, in a sentence: "A498 in 40 wells, SKRC in 40 wells, 8 without a value." */
export function fieldSummary(field: SampleField, values: readonly ValueEntry[], samples: Samples, imageKeys: readonly string[], noun: string): string {
  const used = imageKeys.filter((key) => !leftOut(samples, key))
  const blank = used.filter((key) => sampleValue(field, key) === undefined).length
  const parts = values.filter((entry) => entry.count > 0).map((entry) => `${entry.value} in ${count(entry.count, noun)}`)
  if (blank > 0) parts.push(`${count(blank, noun)} without a value`)
  return parts.length > 0 ? `${field.name}: ${parts.join(', ')}.` : `${field.name}: no values yet.`
}

/** What happens to left-out images, in a sentence. */
export function leftOutSummary(samples: Samples, imageKeys: readonly string[], noun: string): string {
  const out = imageKeys.filter((key) => leftOut(samples, key)).length
  if (out === 0) return `No ${noun}s left out.`
  const { measure, inSummaries } = samples.leaveOut
  if (!measure) return `${count(out, noun)} left out: not outlined, measured or exported.`
  return inSummaries
    ? `${count(out, noun)} marked as left out: measured and in summary sheets, with a left_out column.`
    : `${count(out, noun)} left out of summary sheets: still outlined and measured, with a left_out column.`
}

/** The wizard footer's line for the step: "80 wells (16 left out): cell line, treatment". */
export function samplesSummary(settings: Settings, imageKeys: readonly string[], noun: string): string {
  const { samples } = settings
  const out = imageKeys.filter((key) => leftOut(samples, key)).length
  const fields = samples.fields.map((field) => field.name)
  const shown = samples.leaveOut.measure ? imageKeys.length : imageKeys.length - out
  const head = `${count(shown, noun)}${out > 0 ? ` (${out} left out)` : ''}`
  return fields.length > 0 ? `${head}: ${fields.join(', ')}` : `${head}, no sample fields`
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

/**
 * A plate map copied from Excel: rows of tab-separated cells. A first row of
 * column numbers and a first column of row letters are headers and dropped,
 * so a map copied with or without them lands on A1.
 */
export function parsePlateMap(text: string): string[][] {
  const rows = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.split('\t').map((cell) => cell.trim()))
  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell === '')) rows.pop()
  if (rows.length === 0) return []
  const numbers = rows[0].filter((cell, at) => !(at === 0 && cell === ''))
  const headerRow = numbers.length > 0 && numbers.every((cell) => /^\d+$/.test(cell))
  const body = headerRow ? rows.slice(1) : rows
  const headerColumn = body.length > 0 && body.every((row) => /^[A-Za-z]{1,2}$/.test(row[0] ?? ''))
  return body.map((row) => (headerColumn ? row.slice(1) : row))
}

/** Which well each pasted cell lands on, from A1; an empty cell clears the well. */
export function pasteTargets(map: readonly string[][], wells: readonly string[][]): { well: string; value: string | null }[] {
  const targets: { well: string; value: string | null }[] = []
  map.forEach((row, r) =>
    row.forEach((cell, c) => {
      const well = wells[r]?.[c]
      if (well !== undefined) targets.push({ well, value: cell === '' ? null : cell })
    }),
  )
  return targets
}
