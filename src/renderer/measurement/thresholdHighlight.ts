import { converter, tabulated, type Conversion } from '../../core/measurement/conversion'
import type { PixelArray } from '../../core/images/types'
import type { Rgb } from '../lib/color'

// The threshold preview: every pixel of one channel at or above the cutoff
// (in the measurement domain, so exactly the pixels the score counts) in one
// colour over the image. Pure.

export type Rgba = [number, number, number, number]

/**
 * RGBA pixels, `color` where the converted value is >= `cutoff` and
 * transparent elsewhere. Reuses `target` when it has the right length (the
 * preview is redrawn on every slider step).
 */
export function highlightPixels(
  channel: { data: PixelArray; range: [number, number] },
  conversion: Conversion,
  cutoff: number,
  color: Rgba,
  target?: Uint8ClampedArray<ArrayBuffer>,
): Uint8ClampedArray<ArrayBuffer> {
  const { data, range } = channel
  const pixels = target?.length === data.length * 4 ? target : new Uint8ClampedArray(data.length * 4)
  const convert = tabulated(converter(conversion, data, range), data)
  // One 32-bit write per pixel; the word is built from bytes, so it is right on either endianness.
  const words = new Uint32Array(pixels.buffer, pixels.byteOffset, data.length)
  const on = new Uint32Array(Uint8ClampedArray.from(color).buffer)[0]
  for (let index = 0; index < data.length; index++) words[index] = convert(data[index]) >= cutoff ? on : 0
  return pixels
}

/** For channels shown in white or grey, whose complement is too dark to see. */
const FALLBACK_HIGHLIGHT: Rgb = [255, 0, 255]

/** The channel colour's complement, so highlighted pixels stand out from the channel itself. */
export function highlightColor([r, g, b]: Rgb): Rgb {
  const complement: Rgb = [255 - r, 255 - g, 255 - b]
  return Math.max(...complement) >= 128 ? complement : FALLBACK_HIGHLIGHT
}
