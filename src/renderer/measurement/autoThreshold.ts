import { domainValue, type MeasurementDomain } from '../../core/measurement/conversion'
import { binCounts, histogramBins, type ValueCounts } from './valueHistogram'

// Suggested cutoffs from a channel's histogram, for bright signal on a dark
// background (fluorescence; ImageJ's "dark background"), so the cutoff is
// the first value counted as signal. Computed on the 256-bin histogram the
// panel draws, as ImageJ's Auto Threshold works on 256 bins; the methods
// follow the same criteria as ImageJ's, though ties may land on another
// value. Pure.

export type AutoMethod = 'otsu' | 'triangle'

/**
 * Each method with when to use it, for the panel's tooltip. Written for the
 * biologists using the app: what they see in the histogram and on the
 * image, not the maths.
 */
export const AUTO_METHODS: readonly { method: AutoMethod; name: string; when: string }[] = [
  {
    method: 'otsu',
    name: 'Otsu',
    when:
      'Finds the value that best separates dim pixels from bright ones. Good when the histogram shows two clear ' +
      'peaks. With only a few positive cells it is often off.',
  },
  {
    method: 'triangle',
    name: 'Triangle',
    when:
      'Finds where the large background peak ends and the tail of brighter pixels begins. Good for sparse ' +
      'staining: most of the image is dark, and the signal is a thin tail with no peak of its own.',
  },
]

/** The suggested cutoff, or null when the histogram has nothing to split. */
export function suggestCutoff(values: ValueCounts, domain: MeasurementDomain, method: AutoMethod): number | null {
  const bins = histogramBins(domain)
  const counts = binCounts(values, bins)
  const first = method === 'otsu' ? otsu(counts) : triangle(counts)
  if (first === null) return null
  // The first signal bin's lowest value.
  return Math.min(Math.max(domainValue(bins.start + first * bins.width, domain), domain.min), domain.max)
}

/** Otsu: the split with the largest between-class variance. Returns the first bin above it. */
function otsu(counts: Float64Array): number | null {
  let total = 0
  let sum = 0
  counts.forEach((count, at) => {
    total += count
    sum += at * count
  })
  let below = 0
  let belowSum = 0
  let best = 0
  let first: number | null = null
  for (let split = 0; split < counts.length - 1; split++) {
    below += counts[split]
    belowSum += split * counts[split]
    const above = total - below
    if (below === 0 || above === 0) continue
    const difference = belowSum / below - (sum - belowSum) / above
    const between = below * above * difference * difference
    if (between > best) {
      best = between
      first = split + 1
    }
  }
  return first
}

/**
 * Triangle (Zack): a line from the peak to just past the brightest value;
 * signal starts at the bin furthest below it. For a fixed line the
 * perpendicular distance is proportional to the vertical one, so that is
 * what is compared.
 */
function triangle(counts: Float64Array): number | null {
  let peak = 0
  counts.forEach((count, at) => {
    if (count > counts[peak]) peak = at
  })
  let last = counts.length - 1
  while (last > peak && counts[last] === 0) last--
  if (last === peak) return null
  // To the empty bin past the last value, as ImageJ draws it.
  const end = last + 1
  let best = 0
  let first: number | null = null
  for (let at = peak + 1; at <= last; at++) {
    const gap = (counts[peak] * (end - at)) / (end - peak) - counts[at]
    if (gap > best) {
      best = gap
      first = at
    }
  }
  return first
}
