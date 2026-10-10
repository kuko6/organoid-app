import type { PixelArray } from '../images/types'
import type { Settings } from '../settings/schema'

// The measurement domain: raw pixel values, or 8-bit values the way the lab's
// protocol converts them. Metrics and thresholds work on converted values;
// "raw" metrics (mean_raw, background) always use the raw ones. Pure.

export type Conversion = Settings['measurement']['conversion']

/** Maps one raw value of a plane into the measurement domain. */
export type Converter = (value: number) => number

/**
 * The converter for one plane. `range` is its darkest and brightest pixel
 * (ImageChannel.range).
 *
 * - imagej-8bit: if-analysis `to_uint8` (ImageJ's scaled conversion): 8-bit
 *   planes stay as they are; others are stretched by their own min/max,
 *   `(v - lo) * (256 / (hi - lo + 1)) + 0.5`, clipped to 0-255 and
 *   truncated. Same operations in the same order (float64), so the same
 *   bits as numpy.
 * - fixed-8bit: 16-bit values divided by 256 for every image.
 * - raw: unchanged.
 */
export function converter(conversion: Conversion, plane: PixelArray, range: [number, number]): Converter {
  if (conversion === 'raw' || plane instanceof Uint8Array) return (value) => value
  if (conversion === 'fixed-8bit') return (value) => clip(Math.floor(value / 256))
  const [lo, hi] = range
  const scale = 256 / (hi - lo + 1)
  // Clipped before truncating, as numpy.clip runs before astype(uint8).
  return (value) => Math.trunc(clip((value - lo) * scale + 0.5))
}

/**
 * The converter as a lookup table for 16-bit planes: one conversion per
 * possible value instead of one per pixel.
 */
export function tabulated(convert: Converter, plane: PixelArray): Converter {
  if (!(plane instanceof Uint16Array)) return convert
  const table = new Float64Array(65536)
  for (let value = 0; value < table.length; value++) table[value] = convert(value)
  return (value) => table[value]
}

/** Whether converted values are whole numbers 0-255 (dense histograms fit). */
export function isEightBit(conversion: Conversion, plane: PixelArray): boolean {
  return conversion !== 'raw' || plane instanceof Uint8Array
}

function clip(value: number): number {
  return Math.min(Math.max(value, 0), 255)
}

export type MeasurementDomain = {
  /** Input bounds: 0-255 for 8-bit values, else this plane's own range. */
  min: number
  max: number
  integer: boolean
  /** Whether values past the bounds can't occur at all (8-bit), not just in this plane. */
  bounded: boolean
}

/** The values a plane's measurements (and so its thresholds) can take. */
export function measurementDomain(conversion: Conversion, plane: PixelArray, range: [number, number]): MeasurementDomain {
  if (isEightBit(conversion, plane)) return { min: 0, max: 255, integer: true, bounded: true }
  const integer = !(plane instanceof Float32Array)
  return { min: Math.min(0, range[0]), max: range[1], integer, bounded: false }
}

/** A typed cutoff made valid for the domain: whole numbers for integer values, 8-bit ones clamped. */
export function domainValue(value: number, domain: MeasurementDomain): number {
  const whole = domain.integer ? Math.round(value) : value
  return domain.bounded ? Math.min(Math.max(whole, domain.min), domain.max) : whole
}
