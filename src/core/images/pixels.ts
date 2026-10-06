import type { PixelArray, PixelType } from './types'

// Pure helpers over decoded pixel planes.

/** Display window percentiles: dark noise and the brightest specks are clipped. */
export const AUTO_CONTRAST_PERCENTILES: [number, number] = [0.01, 0.999]

/** Enough samples for stable percentiles while staying fast on large planes. */
const STATS_SAMPLE_TARGET = 200_000

type DecodedArray = PixelArray | Float64Array

const PIXEL_TYPES: [new (...args: never[]) => PixelArray, PixelType][] = [
  [Uint8Array, 'Uint8'],
  [Uint16Array, 'Uint16'],
  [Uint32Array, 'Uint32'],
  [Int8Array, 'Int8'],
  [Int16Array, 'Int16'],
  [Int32Array, 'Int32'],
  [Float32Array, 'Float32'],
]

export function pixelTypeOf(data: PixelArray): PixelType {
  const found = PIXEL_TYPES.find(([constructor]) => data instanceof constructor)
  if (!found) throw new Error(`Unsupported pixel array ${data.constructor.name}`)
  return found[1]
}

const INTEGER_RANGES: Partial<Record<PixelType, [number, number]>> = {
  Uint8: [0, 255],
  Uint16: [0, 65_535],
  Uint32: [0, 4_294_967_295],
  Int8: [-128, 127],
  Int16: [-32_768, 32_767],
  Int32: [-2_147_483_648, 2_147_483_647],
}

/** Every value the type can hold; null for floats, which have no natural range. */
export function pixelTypeRange(pixelType: PixelType): [number, number] | null {
  return INTEGER_RANGES[pixelType] ?? null
}

/** WebGL has no 64-bit float textures, so Float64 planes are narrowed. */
export function toPixelArray(data: DecodedArray): PixelArray {
  return data instanceof Float64Array ? Float32Array.from(data) : data
}

/**
 * Viv draws every channel of an image with one pixel type. Planes that
 * disagree (e.g. an 8-bit brightfield beside 16-bit fluorescence) are all
 * converted to Float32, which holds every supported integer type exactly
 * except values above 2^24.
 */
export function unifyPixelTypes(planes: PixelArray[]): { pixelType: PixelType; planes: PixelArray[] } {
  const types = new Set(planes.map(pixelTypeOf))
  if (types.size <= 1) return { pixelType: types.values().next().value ?? 'Uint8', planes }
  return { pixelType: 'Float32', planes: planes.map((plane) => Float32Array.from(plane)) }
}

/**
 * Collapses several samples (e.g. an RGB brightfield file assigned to one
 * channel) into one plane by averaging, keeping the pixel type.
 */
export function averagePlanes(planes: PixelArray[]): PixelArray {
  if (planes.length === 1) return planes[0]
  const [first] = planes
  const out = new (first.constructor as new (length: number) => PixelArray)(first.length)
  const integer = !(first instanceof Float32Array)
  for (let index = 0; index < first.length; index++) {
    let sum = 0
    for (const plane of planes) sum += plane[index]
    const mean = sum / planes.length
    out[index] = integer ? Math.round(mean) : mean
  }
  return out
}

/**
 * Exact min/max plus percentile-based display window, from a strided sample.
 * NaN pixels (float images) are ignored.
 */
export function intensityStats(data: PixelArray): {
  range: [number, number]
  autoContrast: [number, number]
} {
  let min = Infinity
  let max = -Infinity
  for (let index = 0; index < data.length; index++) {
    const value = data[index]
    if (value < min) min = value
    if (value > max) max = value
  }
  if (min > max) return { range: [0, 1], autoContrast: [0, 1] }

  const stride = Math.max(1, Math.floor(data.length / STATS_SAMPLE_TARGET))
  const samples = new Float64Array(Math.ceil(data.length / stride))
  let count = 0
  for (let index = 0; index < data.length; index += stride) {
    const value = data[index]
    if (!Number.isNaN(value)) samples[count++] = value
  }
  const sorted = samples.subarray(0, count).sort()
  const at = (fraction: number) =>
    sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * fraction)))]
  const [lowFraction, highFraction] = AUTO_CONTRAST_PERCENTILES
  const low = at(lowFraction)
  // A flat (or near-flat) plane still gets a non-empty window.
  const high = Math.max(at(highFraction), low + (Number.isInteger(low) ? 1 : 1e-6))
  return { range: [min, max], autoContrast: [low, high] }
}
