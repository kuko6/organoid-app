import type { Metric } from '../settings/schema'
import type { ChannelValues, ImageMeasurement } from './measure'

// Metric values from one object's stored channel values (measure.ts). The
// threshold is in the measurement domain and inclusive (values >= it count
// as above), as in if-analysis. Pure.

/** Null when the metric has no value (e.g. an object without pixels). */
export function metricValue(
  metric: Metric,
  values: ChannelValues,
  threshold: number,
  background: number | null,
): number | null {
  const { pixels, histogram } = values
  if (pixels === 0) return null
  // Sums of whole numbers stay exact, so each metric divides once, like
  // if-analysis' `(hist[t:] * arange(t, 256)).sum() / hist.sum()`.
  const sum = (from = -Infinity) => histogram.reduce((total, [value, count]) => (value >= from ? total + value * count : total), 0)
  const countAbove = () => histogram.reduce((total, [value, count]) => (value >= threshold ? total + count : total), 0)
  switch (metric) {
    case 'area':
      return pixels
    case 'mean':
      return sum() / pixels
    case 'median':
      return median(histogram, pixels)
    case 'std': {
      // Population standard deviation (numpy's default).
      const mean = sum() / pixels
      return Math.sqrt(histogram.reduce((total, [value, count]) => total + count * (value - mean) ** 2, 0) / pixels)
    }
    case 'min':
      return histogram[0][0]
    case 'max':
      return histogram[histogram.length - 1][0]
    case 'sum':
      return sum()
    case 'thresholded_mean':
      return sum(threshold) / pixels
    case 'fraction_above':
      return countAbove() / pixels
    case 'mean_above': {
      const above = countAbove()
      return above > 0 ? sum(threshold) / above : null
    }
    case 'mean_raw':
      return values.rawSum / pixels
    case 'background_subtracted_mean':
      return background === null ? null : values.rawSum / pixels - background
  }
}

/**
 * Metrics of the object itself rather than of a channel's values: the
 * same whatever the channel, so they need no measured channel.
 */
export function isObjectMetric(metric: Metric): boolean {
  return metric === 'area'
}

/** Whether any metric reads a channel's values; with the area alone none does. */
export function readsChannels(metrics: readonly Metric[]): boolean {
  return metrics.some((metric) => !isObjectMetric(metric))
}

/** One object's values: object metrics once, channel metrics per channel. */
export type ObjectMetrics = {
  own: Partial<Record<Metric, number | null>>
  /** Channel -> metric -> value. */
  channels: Record<string, Partial<Record<Metric, number | null>>>
}

/** A metric's value for one object, in one channel unless it is an object metric. */
export function metricOf(values: ObjectMetrics, metric: Metric, channel: string | null): number | null {
  if (isObjectMetric(metric)) return values.own[metric] ?? null
  return channel === null ? null : (values.channels[channel]?.[metric] ?? null)
}

/**
 * Every metric, per object of one image (in the measurement's order): object
 * metrics from the object's own pixels, the others per channel. `cutoffs`
 * holds each channel's threshold.
 */
export function objectMetrics(
  measurement: ImageMeasurement,
  channels: readonly string[],
  metrics: readonly Metric[],
  cutoffs: Readonly<Record<string, number>>,
): ObjectMetrics[] {
  const own = metrics.filter(isObjectMetric)
  const perChannel = metrics.filter((metric) => !isObjectMetric(metric))
  return measurement.objects.map((object) => {
    const values: ObjectMetrics = {
      // An object without pixels has no area, as metricValue says for a channel.
      own: Object.fromEntries(own.map((metric) => [metric, object.pixels > 0 ? object.pixels : null])),
      channels: {},
    }
    for (const channel of channels) {
      const measured = object.channels[channel]
      const background = measurement.background[channel] ?? null
      values.channels[channel] = Object.fromEntries(
        perChannel.map((metric) => [metric, measured ? metricValue(metric, measured, cutoffs[channel] ?? 0, background) : null]),
      )
    }
    return values
  })
}

/** pandas' mean: missing values are skipped. */
export function meanOf(values: readonly (number | null | undefined)[]): number | null {
  const present = values.filter((value): value is number => typeof value === 'number')
  return present.length > 0 ? present.reduce((sum, value) => sum + value, 0) / present.length : null
}

/** Metrics whose value depends on the threshold. */
export function usesThreshold(metric: Metric): boolean {
  return metric === 'thresholded_mean' || metric === 'fraction_above' || metric === 'mean_above'
}

/** Metrics with whole-number values (written without decimals). */
export function isWholeNumberMetric(metric: Metric): boolean {
  return metric === 'area'
}

/** numpy.median: the mean of the two middle values for an even count. */
function median(histogram: readonly [number, number][], pixels: number): number {
  const low = Math.floor((pixels - 1) / 2)
  const high = Math.ceil((pixels - 1) / 2)
  return (valueAtRank(histogram, low) + valueAtRank(histogram, high)) / 2
}

function valueAtRank(histogram: readonly [number, number][], rank: number): number {
  let seen = 0
  for (const [value, count] of histogram) {
    seen += count
    if (seen > rank) return value
  }
  return histogram[histogram.length - 1][0]
}
