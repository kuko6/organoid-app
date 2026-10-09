import type { ProjectFile } from '../project/projectFile'
import { measuredChannels } from '../settings/channelRules'
import { MEASUREMENTS_SHEET, patternGroupNames, type Metric, type Settings } from '../settings/schema'
import type { ImageMeasurement } from './measure'
import { isWholeNumberMetric, metricValue } from './metrics'

// The export's tables, laid out by the settings: one measurements table with
// a row per object and measured channel, and one summary per
// `export.summaries` entry. For the Kami template that is if-analysis'
// measurements.csv and the quantification notebook's sheets. Groups and rows
// sort like Python/pandas strings (by code unit, so "ROI10" < "ROI2"). Pure.

export type Cell = string | number | null
export type Column = { name: string; kind: 'text' | 'integer' | 'real' }
export type Table = { name: string; columns: Column[]; rows: Cell[][] }

export type MeasuredObjects = {
  name: string
  fields: Record<string, string>
  /** Objects in export order: object n is objects[n - 1]. */
  measurement: ImageMeasurement
}

type Thresholds = ProjectFile['thresholds']

export function measurementTables(
  images: readonly MeasuredObjects[],
  settings: Settings,
  thresholds: Thresholds,
): { tables: Table[]; warnings: string[] } {
  const channels = measuredChannels(settings)
  const { metrics } = settings.measurement
  const name = (id: string) => settings.export.columns[id] ?? id
  const columnIds = measurementColumnIds(settings)
  const fieldIds = columnIds.filter((id) => !SPECIAL_COLUMNS.has(id) && !metrics.includes(id as Metric))
  const imageKey = settings.inputs.imageKey
  const sorted = [...images].sort((a, b) => compareTuples(imageKey.map((f) => a.fields[f]), imageKey.map((f) => b.fields[f])))

  const warnings = new Set<string>()
  const objects: ObjectValues[] = []
  for (const image of sorted) {
    const cutoffs = Object.fromEntries(
      channels.map((channel) => [channel, threshold(settings, thresholds, image, channel, warnings)]),
    )
    image.measurement.objects.forEach((object, at) => {
      const values: ObjectValues['values'] = {}
      for (const channel of channels) {
        const measured = object.channels[channel]
        const background = image.measurement.background[channel] ?? null
        values[channel] = Object.fromEntries(
          metrics.map((metric) => [metric, measured ? metricValue(metric, measured, cutoffs[channel], background) : null]),
        )
      }
      objects.push({ image, number: at + 1, values, thresholds: cutoffs })
    })
  }

  // Per image: every channel's rows, object by object (if-analysis' order).
  const rows: Cell[][] = []
  for (const image of sorted) {
    const ofImage = objects.filter((object) => object.image === image)
    for (const channel of channels) {
      for (const object of ofImage) {
        rows.push(
          columnIds.map((id): Cell => {
            if (id === 'object') return object.number
            if (id === 'channel') return channel
            if (id === 'threshold') return object.thresholds[channel]
            if (metrics.includes(id as Metric)) return object.values[channel][id as Metric] ?? null
            return image.fields[id] ?? null
          }),
        )
      }
    }
  }
  const measurements: Table = {
    name: MEASUREMENTS_SHEET,
    columns: columnIds.map((id) => ({ name: name(id), kind: columnKind(id, metrics) })),
    rows,
  }
  const summaries = settings.export.summaries.map((summary) =>
    summaryTable(summary, objects, { fieldIds, channels, metrics, imageKey, name }),
  )
  return { tables: [measurements, ...summaries], warnings: [...warnings] }
}

type ObjectValues = {
  image: MeasuredObjects
  number: number
  /** Channel -> metric -> value. */
  values: Record<string, Partial<Record<Metric, number | null>>>
  thresholds: Record<string, number>
}

const SPECIAL_COLUMNS = new Set(['object', 'channel', 'threshold'])

/**
 * Column ids of the measurements table: by default the image key fields,
 * object, channel, metrics, the other fields and the threshold (when the
 * settings use thresholds); `export.columnOrder` moves listed ones first.
 */
function measurementColumnIds(settings: Settings): string[] {
  const fields = patternGroupNames(settings.inputs.pattern).filter((field) => field !== 'channel')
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

function columnKind(id: string, metrics: readonly Metric[]): Column['kind'] {
  if (id === 'object' || id === 'threshold') return 'integer'
  if (metrics.includes(id as Metric)) return isWholeNumberMetric(id as Metric) ? 'integer' : 'real'
  return 'text'
}

/**
 * The cutoff for one image and channel, from project.json `thresholds`
 * (scope value -> channel -> cutoff; "*" for global). Channels the settings
 * don't threshold use 0, and so do missing values, with a warning.
 */
function threshold(
  settings: Settings,
  thresholds: Thresholds,
  image: MeasuredObjects,
  channel: string,
  warnings: Set<string>,
): number {
  const { scope, field, channels } = settings.measurement.thresholds
  if (scope === 'none' || !channels.includes(channel)) return 0
  const key = scope === 'global' ? '*' : scope === 'image' ? image.name : (image.fields[field ?? ''] ?? '')
  const value = thresholds[key]?.[channel]
  if (value !== undefined) return value
  const where = scope === 'global' ? 'globally' : scope === 'image' ? `for image ${key}` : `for ${field} ${key}`
  warnings.add(`No ${channel} threshold ${where} (scored with 0)`)
  return 0
}

function summaryTable(
  summary: Settings['export']['summaries'][number],
  objects: readonly ObjectValues[],
  layout: {
    fieldIds: readonly string[]
    channels: readonly string[]
    metrics: readonly Metric[]
    imageKey: readonly string[]
    name: (id: string) => string
  },
): Table {
  const { by, weight } = summary
  const { fieldIds, channels, metrics, imageKey, name } = layout
  const groups = new Map<string, ObjectValues[]>()
  for (const object of objects) {
    const key = JSON.stringify(by.map((field) => object.image.fields[field]))
    groups.set(key, [...(groups.get(key) ?? []), object])
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => compareTuples(JSON.parse(a), JSON.parse(b)))
  // Fields that never vary within a group come along (e.g. a sample's patient).
  const carried = fieldIds.filter(
    (field) =>
      !by.includes(field) &&
      ordered.every(([, members]) => members.every((object) => object.image.fields[field] === members[0].image.fields[field])),
  )
  const countImages = !imageKey.every((field) => by.includes(field))
  const means = metrics.flatMap((metric) => channels.map((channel) => ({ metric, channel })))

  const columns: Column[] = [
    ...[...by, ...carried].map((field): Column => ({ name: name(field), kind: 'text' })),
    ...means.map(({ metric, channel }): Column => ({ name: `mean_${name(metric)}_${channel}`, kind: 'real' })),
    ...(countImages ? [{ name: name('n_images'), kind: 'integer' as const }] : []),
    { name: name('n_objects'), kind: 'integer' },
  ]
  const rows = ordered.map(([key, members]): Cell[] => {
    const images = [...new Set(members.map((object) => object.image))]
    return [
      ...(JSON.parse(key) as string[]),
      ...carried.map((field) => members[0].image.fields[field]),
      ...means.map(({ metric, channel }) => {
        const valuesOf = (group: readonly ObjectValues[]) => group.map((object) => object.values[channel][metric] ?? null)
        return weight === 'image'
          ? mean(images.map((image) => mean(valuesOf(members.filter((object) => object.image === image)))))
          : mean(valuesOf(members))
      }),
      ...(countImages ? [images.length] : []),
      members.length,
    ]
  })
  return { name: summary.name, columns, rows }
}

/** pandas' mean: missing values are skipped. */
function mean(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null)
  return present.length > 0 ? present.reduce((sum, value) => sum + value, 0) / present.length : null
}

/** Python's tuple order on strings (by code unit). */
function compareTuples(a: readonly (string | undefined)[], b: readonly (string | undefined)[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const x = a[index] ?? ''
    const y = b[index] ?? ''
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}
