import type { GroupedImage } from '../../core/grouping/groupFiles'
import { measuredChannels } from '../../core/settings/channelRules'
import { columnName, measurementColumnIds, patternFields, rowsPerChannel } from '../../core/settings/columns'
import { METRICS, type Metric, type Settings } from '../../core/settings/schema'

// The Measurement step's "What you'll get": the measurements table as the
// export lays it out (its columns, in order, by their export names), filled
// with the first image's fields and example numbers. Pure.

export type PreviewColumn = { id: string; name: string; numeric: boolean; metric: boolean }
export type Preview = { columns: PreviewColumn[]; rows: string[][] }

const ROWS = 3

/** Example values per metric, one per row; they show the kind of number, not a result. */
const EXAMPLES: Record<Metric, readonly number[]> = {
  area: [11008, 6580, 19461],
  mean: [61.4, 38.2, 72.9],
  median: [58, 35, 70],
  std: [14.2, 9.8, 17.5],
  min: [12, 8, 15],
  max: [231, 187, 255],
  sum: [675891, 251356, 1418707],
  thresholded_mean: [41.27, 18.64, 52.9],
  fraction_above: [0.62, 0.31, 0.74],
  mean_above: [66.5, 60.1, 71.4],
  mean_raw: [1843.2, 1120.6, 2207.9],
  background_subtracted_mean: [1421.7, 699.1, 1786.4],
}
const THRESHOLD_EXAMPLES = [38, 52]

const isMetric = (id: string): id is Metric => (METRICS as readonly string[]).includes(id)

/** "11 008" (a thin space between thousands, as the design system writes numbers), "41.27". */
export function exampleNumber(value: number): string {
  if (Number.isInteger(value)) return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return value.toFixed(2)
}

/** The objects one row stands for, in the lab's word: "organoid" for a template whose class is Organoid. */
export function objectNoun(settings: Settings): string {
  return (settings.segmentation.classes[0] ?? 'object').toLowerCase()
}

/**
 * Three example rows: object 1 in each measured channel, then the next
 * objects, so a table with a channel column shows one row per object and
 * channel, as the export writes it (objects 1-3 without one).
 */
export function measurementPreview(settings: Settings, image: GroupedImage | undefined): Preview {
  const fields = new Set(patternFields(settings))
  const channels = rowsPerChannel(settings) ? measuredChannels(settings) : []
  const columns = measurementColumnIds(settings).map((id) => ({
    id,
    name: columnName(settings, id),
    numeric: isMetric(id) || id === 'object' || id === 'threshold',
    metric: isMetric(id),
  }))
  const rows = Array.from({ length: ROWS }, (_, row) => {
    const channelIndex = channels.length > 0 ? row % channels.length : 0
    const object = channels.length > 0 ? Math.floor(row / channels.length) + 1 : row + 1
    return columns.map(({ id }) => {
      if (isMetric(id)) return exampleNumber(EXAMPLES[id][row])
      if (id === 'object') return String(object)
      if (id === 'channel') return channels[channelIndex] ?? '–'
      if (id === 'threshold') return String(THRESHOLD_EXAMPLES[channelIndex % THRESHOLD_EXAMPLES.length])
      if (fields.has(id)) return image?.fields[id] ?? '…'
      return ''
    })
  })
  return { columns, rows }
}
