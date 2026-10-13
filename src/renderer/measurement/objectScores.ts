import type { ImageMeasurement } from '../../core/measurement/measure'
import { isWholeNumberMetric, meanOf, objectMetrics, usesThreshold } from '../../core/measurement/metrics'
import { measuredChannels } from '../../core/settings/channelRules'
import type { Metric, Settings } from '../../core/settings/schema'

// The open image's objects with one metric's values per measured channel, as
// the measurement panel lists them: numbered like the export (index order),
// with the image's mean (the ROI summary row). One metric at a time keeps the
// panel narrow however many metrics the settings list. Pure.

export type ScoreMetric = { metric: Metric; name: string }

export type ObjectScores = ScoreMetric & {
  whole: boolean
  channels: string[]
  rows: { id: string; number: number; values: (number | null)[] }[]
  /** Per channel: the mean over the image's objects. */
  means: (number | null)[]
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

export function objectScores(
  measurement: ImageMeasurement,
  settings: Settings,
  cutoffs: Readonly<Record<string, number>>,
  metric: Metric,
): ObjectScores {
  const channels = measuredChannels(settings)
  const values = objectMetrics(measurement, channels, [metric], cutoffs)
  const rows = measurement.objects.map((object, at) => ({
    id: object.id,
    number: at + 1,
    values: channels.map((channel) => values[at][channel][metric] ?? null),
  }))
  return {
    metric,
    name: settings.export.columns[metric] ?? metric,
    whole: isWholeNumberMetric(metric),
    channels,
    rows,
    means: channels.map((_, column) => meanOf(rows.map((row) => row.values[column]))),
  }
}

/** A value for the panel: whole numbers bare, others with two decimals. */
export function formatScore(value: number | null, whole: boolean): string {
  if (value === null) return ''
  return whole ? String(value) : value.toFixed(2)
}
