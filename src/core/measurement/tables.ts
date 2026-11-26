import { measuredChannels } from '../settings/channelRules'
import { columnLayout, columnName, measurementColumnIds, rowsPerChannel } from '../settings/columns'
import { countsInSummaries } from '../settings/samples'
import { MEASUREMENTS_SHEET, type Metric, type Settings } from '../settings/schema'
import type { ImageMeasurement } from './measure'
import { isObjectMetric, isWholeNumberMetric, meanOf, metricOf, objectMetrics, type ObjectMetrics } from './metrics'
import { cutoff, describeThresholdKey, thresholdKey, type Thresholds } from './thresholds'

// The export's tables, laid out by the settings: one measurements table with
// a row per object and measured channel (a row per object when only object
// metrics such as the area are measured), and one summary per
// `export.summaries` entry. For the Gen5 template that is if-analysis'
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

export function measurementTables(
  images: readonly MeasuredObjects[],
  settings: Settings,
  thresholds: Thresholds,
): { tables: Table[]; warnings: string[] } {
  const perChannel = rowsPerChannel(settings)
  // Without rows per channel no channel is read, so no threshold is missing.
  const channels = perChannel ? measuredChannels(settings) : []
  const { metrics } = settings.measurement
  const name = (id: string) => columnName(settings, id)
  const columnIds = measurementColumnIds(settings)
  // Summaries carry fields left out of the measurements table too.
  const fieldIds = columnLayout(settings).filter((id) => !SPECIAL_COLUMNS.has(id) && !metrics.includes(id as Metric))
  const imageKey = settings.inputs.imageKey
  const sorted = [...images].sort((a, b) => compareTuples(imageKey.map((f) => a.fields[f]), imageKey.map((f) => b.fields[f])))

  const warnings = new Set<string>()
  const objects: ObjectValues[] = []
  for (const image of sorted) {
    const cutoffs = Object.fromEntries(
      channels.map((channel) => [channel, threshold(settings, thresholds, image, channel, warnings)]),
    )
    objectMetrics(image.measurement, channels, metrics, cutoffs).forEach((values, at) => {
      objects.push({ image, number: at + 1, values, thresholds: cutoffs })
    })
  }

  // Per image: every channel's rows, object by object (if-analysis' order).
  const row = (object: ObjectValues, channel: string | null): Cell[] =>
    columnIds.map((id): Cell => {
      if (id === 'object') return object.number
      if (id === 'channel') return channel
      if (id === 'threshold') return channel === null ? null : object.thresholds[channel]
      if (metrics.includes(id as Metric)) return metricOf(object.values, id as Metric, channel)
      return object.image.fields[id] ?? null
    })
  const rows: Cell[][] = []
  for (const image of sorted) {
    const ofImage = objects.filter((object) => object.image === image)
    if (!perChannel) rows.push(...ofImage.map((object) => row(object, null)))
    for (const channel of channels) rows.push(...ofImage.map((object) => row(object, channel)))
  }
  const measurements: Table = {
    name: MEASUREMENTS_SHEET,
    columns: columnIds.map((id) => ({ name: name(id), kind: columnKind(id, metrics) })),
    rows,
  }
  // Left-out images that are still measured stay out of summaries unless they count.
  const summarised = objects.filter((object) => countsInSummaries(settings.samples, object.image.fields))
  const summaries = settings.export.summaries.map((summary) =>
    summaryTable(summary, summarised, { fieldIds, channels, metrics, imageKey, name }),
  )
  return { tables: [measurements, ...summaries], warnings: [...warnings] }
}

type ObjectValues = {
  image: MeasuredObjects
  number: number
  values: ObjectMetrics
  thresholds: Record<string, number>
}

const SPECIAL_COLUMNS = new Set(['object', 'channel', 'threshold'])

function columnKind(id: string, metrics: readonly Metric[]): Column['kind'] {
  if (id === 'object' || id === 'threshold') return 'integer'
  if (metrics.includes(id as Metric)) return isWholeNumberMetric(id as Metric) ? 'integer' : 'real'
  return 'text'
}

/** The cutoff for one image and channel; a missing one scores with 0, with a warning. */
function threshold(
  settings: Settings,
  thresholds: Thresholds,
  image: MeasuredObjects,
  channel: string,
  warnings: Set<string>,
): number {
  const value = cutoff(settings, thresholds, image, channel)
  if (value !== undefined) return value
  const key = thresholdKey(settings, image) ?? ''
  const where = settings.measurement.thresholds.scope === 'global' ? '' : ` for ${describeThresholdKey(settings, key)}`
  warnings.add(`No ${channel} threshold${where} (scored with 0)`)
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
  // Object metrics once ("mean_area"), the others per channel ("mean_score_GFP").
  const means = metrics.flatMap((metric) =>
    isObjectMetric(metric) ? [{ metric, channel: null }] : channels.map((channel): { metric: Metric; channel: string | null } => ({ metric, channel })),
  )

  const columns: Column[] = [
    ...[...by, ...carried].map((field): Column => ({ name: name(field), kind: 'text' })),
    ...means.map(({ metric, channel }): Column => ({
      name: channel === null ? `mean_${name(metric)}` : `mean_${name(metric)}_${channel}`,
      kind: 'real',
    })),
    ...(countImages ? [{ name: name('n_images'), kind: 'integer' as const }] : []),
    { name: name('n_objects'), kind: 'integer' },
  ]
  const rows = ordered.map(([key, members]): Cell[] => {
    const images = [...new Set(members.map((object) => object.image))]
    return [
      ...(JSON.parse(key) as string[]),
      ...carried.map((field) => members[0].image.fields[field]),
      ...means.map(({ metric, channel }) => {
        const valuesOf = (group: readonly ObjectValues[]) => group.map((object) => metricOf(object.values, metric, channel))
        return weight === 'image'
          ? meanOf(images.map((image) => meanOf(valuesOf(members.filter((object) => object.image === image)))))
          : meanOf(valuesOf(members))
      }),
      ...(countImages ? [images.length] : []),
      members.length,
    ]
  })
  return { name: summary.name, columns, rows }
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
