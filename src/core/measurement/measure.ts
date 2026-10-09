import { boundingBox, translate } from '../annotations/geometry'
import { fillPolygon } from '../annotations/raster'
import type { Point } from '../annotations/types'
import type { PixelArray } from '../images/types'
import { converter, isEightBit, type Conversion } from './conversion'

// Measures one image's objects: which pixels each covers (pixel-centre rule,
// as the export and skimage rasterise), and per measured channel a histogram
// of converted values plus raw sums. Every metric and threshold is computed
// from these later (metrics.ts), so changing a threshold never rereads the
// image. Pure.

export type ChannelValues = {
  /** Object pixels. */
  pixels: number
  /** Sum of their raw values. */
  rawSum: number
  /** [converted value, pixel count], ascending, only values present. */
  histogram: [number, number][]
}

export type ImageMeasurement = {
  /** Per measured channel: median raw value of the pixels outside every object (null if none). */
  background: Record<string, number | null>
  objects: { id: string; channels: Record<string, ChannelValues> }[]
}

export type MeasuredImage = {
  width: number
  height: number
  channels: readonly { label: string; data: PixelArray; range: [number, number] }[]
}

export function measureImage(
  image: MeasuredImage,
  objects: readonly { id: string; points: readonly Point[] }[],
  options: { conversion: Conversion; channels: readonly string[] },
): ImageMeasurement {
  const { width, height } = image
  const covered = new Uint8Array(width * height)
  const pixelsOf = objects.map((object) => {
    const pixels = objectPixels(object.points, width, height)
    for (const index of pixels) covered[index] = 1
    return pixels
  })
  const background: Record<string, number | null> = {}
  const measured = objects.map((object) => ({ id: object.id, channels: {} as Record<string, ChannelValues> }))
  for (const label of options.channels) {
    const channel = image.channels.find((candidate) => candidate.label === label)
    if (!channel) throw new Error(`The measured channel "${label}" isn't in this image.`)
    const convert = lookup(converter(options.conversion, channel.data, channel.range), channel.data)
    const eightBit = isEightBit(options.conversion, channel.data)
    pixelsOf.forEach((pixels, at) => {
      measured[at].channels[label] = channelValues(channel.data, pixels, convert, eightBit)
    })
    background[label] = medianOutside(channel.data, covered)
  }
  return { background, objects: measured }
}

/** Image indices of the pixels whose centre lies inside the ring. */
function objectPixels(points: readonly Point[], width: number, height: number): Int32Array {
  const box = boundingBox(points)
  const x0 = Math.max(0, Math.floor(box.minX))
  const y0 = Math.max(0, Math.floor(box.minY))
  const boxWidth = Math.min(width, Math.ceil(box.maxX)) - x0
  const boxHeight = Math.min(height, Math.ceil(box.maxY)) - y0
  if (boxWidth <= 0 || boxHeight <= 0) return new Int32Array(0)
  // Rasterised over its bounds on the image; whole-pixel offsets keep centres aligned.
  const inside = new Uint8Array(boxWidth * boxHeight)
  fillPolygon(inside, boxWidth, boxHeight, translate(points, -x0, -y0))
  const pixels: number[] = []
  for (let index = 0; index < inside.length; index++) {
    if (inside[index]) pixels.push((Math.floor(index / boxWidth) + y0) * width + (index % boxWidth) + x0)
  }
  return Int32Array.from(pixels)
}

function channelValues(data: PixelArray, pixels: Int32Array, convert: (value: number) => number, eightBit: boolean): ChannelValues {
  let rawSum = 0
  if (eightBit) {
    const counts = new Float64Array(256)
    for (const index of pixels) {
      const value = data[index]
      rawSum += value
      counts[convert(value)] += 1
    }
    const histogram: [number, number][] = []
    counts.forEach((count, value) => {
      if (count > 0) histogram.push([value, count])
    })
    return { pixels: pixels.length, rawSum, histogram }
  }
  const counts = new Map<number, number>()
  for (const index of pixels) {
    const value = data[index]
    rawSum += value
    const converted = convert(value)
    counts.set(converted, (counts.get(converted) ?? 0) + 1)
  }
  return { pixels: pixels.length, rawSum, histogram: [...counts].sort((a, b) => a[0] - b[0]) }
}

/** 16-bit planes get a lookup table: one conversion per value instead of per pixel. */
function lookup(convert: (value: number) => number, data: PixelArray): (value: number) => number {
  if (!(data instanceof Uint16Array)) return convert
  const table = new Float64Array(65536)
  for (let value = 0; value < table.length; value++) table[value] = convert(value)
  return (value) => table[value]
}

/** numpy.median of the uncovered pixels: the mean of the two middle values for an even count. */
function medianOutside(data: PixelArray, covered: Uint8Array): number | null {
  let count = 0
  for (let index = 0; index < covered.length; index++) if (!covered[index]) count += 1
  if (count === 0) return null
  // The values ranked (count - 1) / 2 rounded down and up.
  const low = Math.floor((count - 1) / 2)
  const high = Math.ceil((count - 1) / 2)
  if (data instanceof Uint8Array || data instanceof Uint16Array) {
    const counts = new Float64Array(data instanceof Uint8Array ? 256 : 65536)
    for (let index = 0; index < covered.length; index++) if (!covered[index]) counts[data[index]] += 1
    return (valueAtRank(counts, low) + valueAtRank(counts, high)) / 2
  }
  const values = new Float64Array(count)
  let at = 0
  for (let index = 0; index < covered.length; index++) if (!covered[index]) values[at++] = data[index]
  values.sort()
  return (values[low] + values[high]) / 2
}

function valueAtRank(counts: Float64Array, rank: number): number {
  let seen = 0
  for (let value = 0; value < counts.length; value++) {
    seen += counts[value]
    if (seen > rank) return value
  }
  return counts.length - 1
}
