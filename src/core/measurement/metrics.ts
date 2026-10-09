import type { Metric } from '../settings/schema'
import type { ChannelValues } from './measure'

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
