import type { PixelArray } from '../../core/images/types'
import { measurementDomain, type MeasurementDomain } from '../../core/measurement/conversion'
import { histogramBins, PLOT_BINS, type HistogramBins } from '../measurement/valueHistogram'

// The channel editor's contrast plot: this image's raw pixel values along the
// axis, with the display window's two edges as handles. Pure.

export type ContrastAxis = { domain: MeasurementDomain; bins: HistogramBins }

/** The plot's axis: 0-255 for 8-bit planes, else this plane's own range (from 0 when it starts above). */
export function contrastAxis(plane: { data: PixelArray; range: [number, number] }): ContrastAxis {
  const domain = measurementDomain('raw', plane.data, plane.range)
  return { domain, bins: histogramBins(domain, PLOT_BINS) }
}

/** The smallest window: one whole value, or one bin for decimal values. */
export function windowStep(axis: ContrastAxis): number {
  return axis.domain.integer ? 1 : axis.bins.width
}

/** Moves one edge of the window to `value`, never past the other edge. */
export function moveEdge(window: [number, number], edge: 'low' | 'high', value: number, step: number): [number, number] {
  const [low, high] = window
  return edge === 'low' ? [Math.min(value, high - step), high] : [low, Math.max(value, low + step)]
}

/** An arrow key's move: one bin, ten with Shift. */
export function arrowStep(axis: ContrastAxis, shift: boolean): number {
  const bin = axis.domain.integer ? Math.max(1, axis.bins.width) : axis.bins.width
  return bin * (shift ? 10 : 1)
}
