import type { PixelArray } from '../../core/images/types'
import { converter, domainValue, type Conversion, type MeasurementDomain } from '../../core/measurement/conversion'
import type { ChannelValues } from '../../core/measurement/measure'

// The threshold histogram, as ImageJ's Threshold dialog shows it: one
// channel's converted values over the whole image and over its objects, with
// the cutoff dragged along the value axis. Pure.

/** [converted value, pixel count], ascending, only values present (as in ChannelValues). */
export type ValueCounts = ChannelValues['histogram']

/** Every pixel of a plane in the measurement domain. */
export function planeValues(channel: { data: PixelArray; range: [number, number] }, conversion: Conversion): ValueCounts {
  const { data, range } = channel
  const convert = converter(conversion, data, range)
  if (data instanceof Uint8Array || data instanceof Uint16Array) {
    // Counting raw values first converts each possible value once, not once per pixel.
    const raw = new Float64Array(data instanceof Uint8Array ? 256 : 65536)
    for (let index = 0; index < data.length; index++) raw[data[index]] += 1
    const converted = new Map<number, number>()
    raw.forEach((count, value) => {
      if (count === 0) return
      const into = convert(value)
      converted.set(into, (converted.get(into) ?? 0) + count)
    })
    return [...converted].sort((a, b) => a[0] - b[0])
  }
  const values = Float64Array.from(data, convert).sort()
  const counts: [number, number][] = []
  for (const value of values) {
    const last = counts[counts.length - 1]
    if (last?.[0] === value) last[1] += 1
    else counts.push([value, 1])
  }
  return counts
}

/** Several objects' values as one list. */
export function mergeValues(lists: readonly ValueCounts[]): ValueCounts {
  const merged = new Map<number, number>()
  for (const list of lists) for (const [value, count] of list) merged.set(value, (merged.get(value) ?? 0) + count)
  return [...merged].sort((a, b) => a[0] - b[0])
}

/** The pixels a cutoff counts (inclusive, as scores use it) and all pixels. */
export function countAtOrAbove(values: ValueCounts, cutoff: number): { above: number; total: number } {
  let above = 0
  let total = 0
  for (const [value, count] of values) {
    total += count
    if (value >= cutoff) above += count
  }
  return { above, total }
}

/**
 * The value axis: bin i covers [start + i * width, start + (i + 1) * width).
 * A whole-number value v spans [v, v + 1), so the line drawn at a cutoff's
 * left edge has exactly the counted values to its right.
 */
export type HistogramBins = { start: number; width: number; count: number }

/**
 * Bins for histograms drawn in a panel (thresholds, channel contrast): under
 * half a pixel each at panel width, so the steps don't show. Auto Threshold
 * keeps the default 256, as ImageJ's does. 8-bit values get one bin each.
 */
export const PLOT_BINS = 512

export function histogramBins(domain: MeasurementDomain, maxBins = 256): HistogramBins {
  const span = Math.max(domain.integer ? domain.max - domain.min + 1 : domain.max - domain.min, Number.EPSILON)
  if (!domain.integer) return { start: domain.min, width: span / maxBins, count: maxBins }
  const width = Math.ceil(span / maxBins)
  return { start: domain.min, width, count: Math.ceil(span / width) }
}

export function binCounts(values: ValueCounts, bins: HistogramBins): Float64Array {
  const counts = new Float64Array(bins.count)
  for (const [value, count] of values) {
    const at = Math.floor((value - bins.start) / bins.width)
    // A float domain's maximum sits on the axis' end: it belongs to the last bin.
    counts[Math.min(Math.max(at, 0), bins.count - 1)] += count
  }
  return counts
}

/** Where a value sits along the axis, 0 to 1. */
export function valuePosition(value: number, bins: HistogramBins): number {
  return Math.min(Math.max((value - bins.start) / (bins.count * bins.width), 0), 1)
}

/**
 * The cutoff at a position along the axis (0 to 1): the whole value under it,
 * or for decimal values the nearest bin edge (the histogram's resolution).
 * Kept within this plane's values.
 */
export function positionValue(position: number, bins: HistogramBins, domain: MeasurementDomain): number {
  const offset = Math.min(Math.max(position, 0), 1) * bins.count
  const value = domain.integer ? Math.floor(bins.start + offset * bins.width) : bins.start + Math.round(offset) * bins.width
  return Math.min(Math.max(domainValue(value, domain), domain.min), domain.max)
}

/**
 * An SVG path of the counts as steps, one unit wide per bin and `height`
 * tall at the series' peak: an area filled down to the baseline, or just its
 * top edge as a line (a stroked area would also draw the baseline and sides).
 * A log scale keeps small counts visible next to the background's peak.
 */
export function histogramPath(counts: Float64Array, height: number, log: boolean, shape: 'area' | 'line'): string {
  const scale = (count: number) => (log ? Math.log1p(count) : count)
  const peak = scale(Math.max(0, ...counts))
  if (peak === 0) return ''
  const tops = Array.from(counts, (count) => round(height - (scale(count) / peak) * height))
  const steps = tops.map((top, at) => `V${top}H${at + 1}`).join('')
  return shape === 'area' ? `M0 ${height}${steps}V${height}Z` : `M0 ${tops[0]}${steps}`
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
