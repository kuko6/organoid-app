import type { ImageMeasurement } from '../../core/measurement/measure'
import { isWholeNumberMetric, meanOf, objectMetrics, usesThreshold } from '../../core/measurement/metrics'
import { measuredChannels } from '../../core/settings/channelRules'
import type { Metric, Settings } from '../../core/settings/schema'

// The open image's objects as the Measurements panel lists them: numbered
// like the export (index order), each with its area and one metric per
// measured channel (only the area when that is the metric), and the image's
// mean (the ROI summary row). One metric at
// a time keeps the panel narrow however many metrics the settings list. Pure.

export type ScoreMetric = { metric: Metric; name: string }

export type ObjectScores = ScoreMetric & {
  whole: boolean
  /** The channel columns; none when the metric is the area, which every channel shares. */
  channels: string[]
  /**
   * Channels the metric needs a threshold for that the open image's scope
   * value doesn't have yet: their values are null (shown as "–").
   */
  missing: string[]
  rows: { id: string; number: number; area: number | null; values: (number | null)[] }[]
  /** Per channel: the mean over the image's objects. */
  means: (number | null)[]
  meanArea: number | null
}

/** The settings' metrics under their export names (e.g. "score"). */
export function scoreMetrics(settings: Settings): ScoreMetric[] {
  return settings.measurement.metrics.map((metric) => ({ metric, name: settings.export.columns[metric] ?? metric }))
}

/** The metric shown first: the first one thresholds change, since the panel sets them. */
export function defaultScoreMetric(settings: Settings): Metric {
  const { metrics } = settings.measurement
  return metrics.find(usesThreshold) ?? metrics[0]
}

/** `cutoffs` holds each channel's threshold for the open image; undefined where none is set. */
export function objectScores(
  measurement: ImageMeasurement,
  settings: Settings,
  cutoffs: Readonly<Record<string, number | undefined>>,
  metric: Metric,
): ObjectScores {
  const channels = metric === 'area' ? [] : measuredChannels(settings)
  const missing = usesThreshold(metric) ? channels.filter((channel) => cutoffs[channel] === undefined) : []
  const set = Object.fromEntries(channels.map((channel) => [channel, cutoffs[channel] ?? 0]))
  const values = objectMetrics(measurement, channels, [metric], set)
  const rows = measurement.objects.map((object, at) => ({
    id: object.id,
    number: at + 1,
    // Every channel counts the same pixels: the object's area.
    area: Object.values(object.channels)[0]?.pixels ?? null,
    values: channels.map((channel) => (missing.includes(channel) ? null : (values[at][channel][metric] ?? null))),
  }))
  return {
    metric,
    name: settings.export.columns[metric] ?? metric,
    whole: isWholeNumberMetric(metric),
    channels,
    missing,
    rows,
    means: channels.map((_, column) => meanOf(rows.map((row) => row.values[column]))),
    meanArea: meanOf(rows.map((row) => row.area)),
  }
}

/** A value for the panel: whole numbers bare, others with two decimals; "–" when there is none. */
export function formatScore(value: number | null, whole: boolean): string {
  if (value === null) return '–'
  return whole ? String(value) : value.toFixed(2)
}

/** A pixel count with thin spaces between thousands, as the design writes numbers: "18 420". */
export function formatCount(value: number | null): string {
  if (value === null) return '–'
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}
