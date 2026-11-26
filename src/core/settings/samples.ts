import type { Settings } from './schema'

// Samples: what each image holds (cell line, treatment, patient), given per
// value of one field read from the file names (`samples.key`, usually a
// well of a plate). Their fields join the pattern's own on every image, so
// thresholds, summary sheets, export columns and the image list can follow
// them, and images can be left out (skipped, or measured but kept out of
// summary sheets). Values are listed by where they apply: exact key values,
// or well ranges ("A1:H6") when the key values are wells. Pure.

export type Samples = Settings['samples']
export type SampleField = Samples['fields'][number]
export type SampleValue = SampleField['values'][number]

/** The field that marks measured left-out images ("yes" / "no") in the export. */
export const LEFT_OUT_FIELD = 'left_out'

export const NO_SAMPLES: Samples = { key: null, fields: [], leaveOut: { at: [], measure: false, inSummaries: false } }

// ---------------------------------------------------------------- wells

export type Well = {
  /** 1 for A, 26 for Z, 27 for AA (1536-well plates go up to AF). */
  row: number
  column: number
  /** The row letters and column digits as written ("b", "05"). */
  rowText: string
  columnText: string
}

/** A well name ("B5", "b05", "AF48"); null for anything else. */
export function parseWell(text: string): Well | null {
  const match = /^([A-Za-z]{1,2})(\d{1,3})$/.exec(text.trim())
  if (!match) return null
  const letters = match[1].toUpperCase()
  const at = (index: number) => letters.charCodeAt(index) - 64
  const row = letters.length === 1 ? at(0) : 26 * at(0) + at(1)
  const column = Number(match[2])
  if (column < 1) return null
  return { row, column, rowText: match[1], columnText: match[2] }
}

/** Row letters as plates write them: 1 is A, 26 is Z, 27 is AA. */
export function rowLetters(row: number): string {
  const letter = (n: number) => String.fromCharCode(64 + n)
  return row <= 26 ? letter(row) : letter(Math.floor((row - 1) / 26)) + letter(((row - 1) % 26) + 1)
}

export function wellName(row: number, column: number): string {
  return `${rowLetters(row)}${column}`
}

/**
 * Whether a place in a value's list (`at`) covers a key value: the same
 * text, the same well however it is written ("B05" is B5), or a well range
 * ("A1:H6", rows and columns inclusive).
 */
export function covers(at: string, key: string): boolean {
  if (at === key) return true
  const well = parseWell(key)
  if (!well) return false
  const ends = at.split(':')
  if (ends.length === 1) {
    const other = parseWell(at)
    return other !== null && other.row === well.row && other.column === well.column
  }
  if (ends.length !== 2) return false
  const [from, to] = ends.map(parseWell)
  if (!from || !to) return false
  const within = (value: number, a: number, b: number) => value >= Math.min(a, b) && value <= Math.max(a, b)
  return within(well.row, from.row, to.row) && within(well.column, from.column, to.column)
}

/**
 * The places a set of key values takes in a value's list: wells as
 * rectangles (whole columns or blocks become "A2:H2", "A1:H6"; a single
 * well stays "B5"), other values as they are. Deterministic, so the same
 * set always saves the same way.
 */
export function compressKeys(keys: Iterable<string>): string[] {
  const wells: Well[] = []
  const others: string[] = []
  for (const key of new Set(keys)) {
    const well = parseWell(key)
    if (well) wells.push(well)
    else others.push(key)
  }
  // Per column, runs of consecutive rows; then neighbouring columns with
  // the same run merge into one rectangle.
  const byColumn = new Map<number, number[]>()
  for (const well of wells) byColumn.set(well.column, [...(byColumn.get(well.column) ?? []), well.row])
  const runs = new Map<number, [number, number][]>()
  for (const [column, rows] of byColumn) {
    const sorted = [...new Set(rows)].sort((a, b) => a - b)
    const list: [number, number][] = []
    for (const row of sorted) {
      const last = list[list.length - 1]
      if (last && last[1] === row - 1) last[1] = row
      else list.push([row, row])
    }
    runs.set(column, list)
  }
  const rectangles: { rows: [number, number]; columns: [number, number] }[] = []
  for (const column of [...runs.keys()].sort((a, b) => a - b)) {
    for (const run of runs.get(column) ?? []) {
      const open = rectangles.find(
        (rectangle) => rectangle.columns[1] === column - 1 && rectangle.rows[0] === run[0] && rectangle.rows[1] === run[1],
      )
      if (open) open.columns[1] = column
      else rectangles.push({ rows: [...run], columns: [column, column] })
    }
  }
  const places = rectangles.map(({ rows, columns }) => {
    const from = wellName(rows[0], columns[0])
    const to = wellName(rows[1], columns[1])
    return from === to ? from : `${from}:${to}`
  })
  return [...places, ...others.sort()]
}

/** Every well of the rectangles in a list, as names ("A1"), for wells and well ranges only. */
function wellsIn(places: readonly string[]): string[] {
  const names: string[] = []
  for (const at of places) {
    const ends = at.split(':').map(parseWell)
    if (ends.some((end) => end === null)) continue
    const [from, to] = ends.length === 1 ? [ends[0]!, ends[0]!] : [ends[0]!, ends[1]!]
    for (let row = Math.min(from.row, to.row); row <= Math.max(from.row, to.row); row++) {
      for (let column = Math.min(from.column, to.column); column <= Math.max(from.column, to.column); column++) {
        names.push(wellName(row, column))
      }
    }
  }
  return names
}

// ---------------------------------------------------------------- reading

/** A field's value for one key value: an explicit place first, else the well's row or column. */
export function sampleValue(field: SampleField, key: string): string | undefined {
  const listed = field.values.find((value) => value.at.some((at) => covers(at, key)))
  if (listed) return listed.value
  if (field.from === undefined) return undefined
  const well = parseWell(key)
  if (!well) return undefined
  return field.from === 'row' ? well.rowText : well.columnText
}

/** Whether left-out images are still measured, so the export marks them in a column. */
export function measuresLeftOut(samples: Samples): boolean {
  return samples.leaveOut.measure && samples.leaveOut.at.length > 0
}

/** Whether an image (by its pattern fields) is left out. */
export function isLeftOut(samples: Samples, fields: Readonly<Record<string, string>>): boolean {
  const key = samples.key === null ? undefined : fields[samples.key]
  return key !== undefined && samples.leaveOut.at.some((at) => covers(at, key))
}

/** Whether grouping drops an image: left out and not measured. */
export function skipsImage(samples: Samples, fields: Readonly<Record<string, string>>): boolean {
  return !samples.leaveOut.measure && isLeftOut(samples, fields)
}

/** The sample fields of an image, from its pattern fields; fields without a value are left out. */
export function sampleFields(samples: Samples, fields: Readonly<Record<string, string>>): Record<string, string> {
  const key = samples.key === null ? undefined : fields[samples.key]
  if (key === undefined) return {}
  const values: Record<string, string> = {}
  for (const field of samples.fields) {
    const value = sampleValue(field, key)
    if (value !== undefined) values[field.name] = value
  }
  if (measuresLeftOut(samples)) values[LEFT_OUT_FIELD] = isLeftOut(samples, fields) ? 'yes' : 'no'
  return values
}

/** Whether an image's objects count in summary sheets: not left out, or left-out ones are included. */
export function countsInSummaries(samples: Samples, fields: Readonly<Record<string, string>>): boolean {
  return samples.leaveOut.inSummaries || fields[LEFT_OUT_FIELD] !== 'yes'
}

/** The fields samples add to every image: theirs, then the left-out mark when it is exported. */
export function sampleFieldNames(samples: Samples): string[] {
  return [...samples.fields.map((field) => field.name), ...(measuresLeftOut(samples) ? [LEFT_OUT_FIELD] : [])]
}

// ---------------------------------------------------------------- editing

/**
 * Which values a field gives a set of key values, explicit or from the row
 * or column. `keys` is every key value the editor knows of: the images'
 * own, plus every well of a plate.
 */
export function valuesByKey(field: SampleField, keys: readonly string[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const key of keys) {
    const value = sampleValue(field, key)
    if (value !== undefined) map.set(key, value)
  }
  return map
}

/** The key values a list of places covers among `keys`, plus exact entries that aren't among them. */
function keysIn(places: readonly string[], keys: readonly string[]): string[] {
  const covered = keys.filter((key) => places.some((at) => covers(at, key)))
  const loose = places.filter((at) => !at.includes(':') && !keys.includes(at) && !parseWell(at))
  return [...covered, ...loose]
}

/** Every key value an edit may need to keep: `keys` plus the wells and exact values the samples name. */
export function knownKeys(samples: Samples, keys: readonly string[]): string[] {
  const places = [...samples.fields.flatMap((field) => field.values.flatMap((value) => value.at)), ...samples.leaveOut.at]
  const named = [...wellsIn(places), ...places.filter((at) => !at.includes(':') && !parseWell(at))]
  const seen = new Set(keys.map(canonicalKey))
  return [...keys, ...named.filter((key) => !seen.has(canonicalKey(key)))]
}

/** A key value compared as a well when it is one ("B05" and "B5" are one well). */
function canonicalKey(key: string): string {
  const well = parseWell(key)
  return well ? wellName(well.row, well.column) : key
}

function withSamples(settings: Settings, samples: Samples): Settings {
  return { ...settings, samples }
}

function withField(settings: Settings, name: string, change: (field: SampleField) => SampleField): Settings {
  const { samples } = settings
  return withSamples(settings, {
    ...samples,
    fields: samples.fields.map((field) => (field.name === name ? change(field) : field)),
  })
}

/** Sets which field the samples are given for (a well, a sample, a folder). */
export function setSampleKey(settings: Settings, key: string | null): Settings {
  return withSamples(settings, { ...settings.samples, key })
}

/** A field name no other field uses: `base`, else "base 2", "base 3", … */
export function unusedFieldName(settings: Settings, taken: readonly string[], base: string): string {
  const names = new Set([...taken, ...settings.samples.fields.map((field) => field.name)])
  let name = base
  for (let number = 2; names.has(name); number++) name = `${base} ${number}`
  return name
}

/**
 * Adds a field, empty or with one value per row or column of the plate
 * (wells take their row letter or column number until painted otherwise).
 */
export function addSampleField(settings: Settings, name: string, from?: SampleField['from']): Settings {
  const field: SampleField = from ? { name, from, values: [] } : { name, values: [] }
  return withSamples(settings, { ...settings.samples, fields: [...settings.samples.fields, field] })
}

/**
 * Renames a field and every reference to it: the threshold field, summary
 * sheets, export columns and the image list's grouping.
 */
export function renameSampleField(settings: Settings, from: string, to: string): Settings {
  if (from === to) return settings
  const follow = (name: string) => (name === from ? to : name)
  const renamed = withField(settings, from, (field) => ({ ...field, name: to }))
  const { measurement, export: exported, navigator } = renamed
  return {
    ...renamed,
    measurement: {
      ...measurement,
      thresholds: {
        ...measurement.thresholds,
        field: measurement.thresholds.field === undefined ? undefined : follow(measurement.thresholds.field),
      },
    },
    export: {
      ...exported,
      columns: Object.fromEntries(Object.entries(exported.columns).map(([id, name]) => [follow(id), name])),
      columnOrder: exported.columnOrder.map(follow),
      hidden: exported.hidden.map(follow),
      summaries: exported.summaries.map((summary) => ({ ...summary, by: summary.by.map(follow) })),
    },
    navigator: { ...navigator, groupBy: navigator.groupBy === undefined ? undefined : follow(navigator.groupBy) },
  }
}

/**
 * Removes a field and the references to it: one cutoff for all images
 * instead of one per value, summary sheets no longer grouped by it (a sheet
 * grouped by nothing else goes), its column settings.
 */
export function removeSampleField(settings: Settings, name: string): Settings {
  const { samples, measurement, export: exported, navigator } = settings
  const thresholds = measurement.thresholds
  const lost = thresholds.scope === 'field' && thresholds.field === name
  const { [name]: _renamed, ...columns } = exported.columns
  return {
    ...settings,
    samples: { ...samples, fields: samples.fields.filter((field) => field.name !== name) },
    measurement: {
      ...measurement,
      thresholds: lost ? { ...thresholds, scope: 'global', field: undefined } : thresholds,
    },
    export: {
      ...exported,
      columns,
      columnOrder: exported.columnOrder.filter((id) => id !== name),
      hidden: exported.hidden.filter((id) => id !== name),
      summaries: exported.summaries
        .map((summary) => ({ ...summary, by: summary.by.filter((field) => field !== name) }))
        .filter((summary) => summary.by.length > 0),
    },
    navigator: { ...navigator, groupBy: navigator.groupBy === name ? undefined : navigator.groupBy },
  }
}

/** Adds a value nothing has yet, so it can be painted. */
export function addSampleValue(settings: Settings, fieldName: string, value: string): Settings {
  return withField(settings, fieldName, (field) =>
    field.values.some((each) => each.value === value) ? field : { ...field, values: [...field.values, { value, at: [] }] },
  )
}

/**
 * Gives key values a field's value, or takes the explicit one away (null:
 * they fall back to their row or column, or to none). `keys` is every key
 * value the editor knows (`knownKeys`), so no other place is lost.
 */
export function assignSampleValue(
  settings: Settings,
  fieldName: string,
  targets: readonly string[],
  value: string | null,
  keys: readonly string[],
): Settings {
  return withField(settings, fieldName, (field) => {
    const explicit = new Map<string, string>()
    for (const each of field.values) for (const key of keysIn(each.at, keys)) explicit.set(canonicalKey(key), each.value)
    for (const target of targets) {
      if (value === null) explicit.delete(canonicalKey(target))
      else explicit.set(canonicalKey(target), value)
    }
    const order = [...field.values.map((each) => each.value)]
    if (value !== null && !order.includes(value)) order.push(value)
    return {
      ...field,
      values: order.map((name) => ({
        value: name,
        at: compressKeys([...explicit].filter(([, each]) => each === name).map(([key]) => key)),
      })),
    }
  })
}

/**
 * Renames a value. Wells that have it from their row or column get it
 * explicitly; renaming to a value the field already has merges the two.
 */
export function renameSampleValue(
  settings: Settings,
  fieldName: string,
  from: string,
  to: string,
  keys: readonly string[],
): Settings {
  const field = settings.samples.fields.find((each) => each.name === fieldName)
  if (!field || from === to || to === '') return settings
  const holders = [...valuesByKey(field, keys)].filter(([, value]) => value === from).map(([key]) => key)
  const renamed = withField(settings, fieldName, (each) => ({
    ...each,
    values: each.values.some((value) => value.value === to)
      ? each.values.filter((value) => value.value !== from)
      : each.values.map((value) => (value.value === from ? { ...value, value: to } : value)),
  }))
  return assignSampleValue(renamed, fieldName, holders, to, keys)
}

/** Removes a value; its wells fall back to their row or column, or to none. */
export function removeSampleValue(settings: Settings, fieldName: string, value: string): Settings {
  return withField(settings, fieldName, (field) => ({
    ...field,
    values: field.values.filter((each) => each.value !== value),
  }))
}

/** Leaves key values out, or takes them back in. */
export function setLeftOut(settings: Settings, targets: readonly string[], out: boolean, keys: readonly string[]): Settings {
  const { leaveOut } = settings.samples
  const set = new Set(keysIn(leaveOut.at, keys).map(canonicalKey))
  for (const target of targets) {
    if (out) set.add(canonicalKey(target))
    else set.delete(canonicalKey(target))
  }
  return withSamples(settings, { ...settings.samples, leaveOut: { ...leaveOut, at: compressKeys(set) } })
}

/** Whether left-out images are still measured, and whether they count in summary sheets. */
export function setLeaveOutOptions(settings: Settings, options: Partial<Pick<Samples['leaveOut'], 'measure' | 'inSummaries'>>): Settings {
  const leaveOut = { ...settings.samples.leaveOut, ...options }
  // Summaries only see measured images.
  if (!leaveOut.measure) leaveOut.inSummaries = false
  return withSamples(settings, { ...settings.samples, leaveOut })
}
