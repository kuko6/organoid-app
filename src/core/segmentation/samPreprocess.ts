import type { PixelArray } from '../images/types'

// The image a SAM-family model sees, built exactly like if-analysis builds it
// (src/sam_prompt_worker.py feeding MobileSAM's SamPredictor):
//
// 1. Each input channel is stretched to 8 bits between its 1st and 99.5th
//    percentiles (numpy's linear percentile, float64 arithmetic, truncation).
//    One input channel is replicated to RGB.
// 2. The longest side is resized to 1024 with Pillow's bilinear filter
//    (antialiased, 8-bit fixed point), as torchvision's PIL resize does.
// 3. Pixels are normalised with the model's mean/std in float32 and the
//    image is zero-padded to 1024².
//
// Every step is ported for bit-exact results; model_export.check_sam_onnx
// --fixture in if-analysis writes references for the test.

export type SamInputRecipe = {
  percentiles: [number, number]
  longestSide: number
  pixelMean: [number, number, number]
  pixelStd: [number, number, number]
}

/** Size after scaling the longest side to `longestSide` (SAM's get_preprocess_shape). */
export function preprocessShape(width: number, height: number, longestSide: number) {
  const scale = longestSide / Math.max(width, height)
  return { width: Math.trunc(width * scale + 0.5), height: Math.trunc(height * scale + 0.5) }
}

// --- 1. percentile stretch -----------------------------------------------------

/**
 * numpy.percentile(values[finite], q) with the default linear method. Integer
 * planes use a histogram (exact and fast); others sort.
 */
export function percentiles(data: PixelArray, qs: readonly number[]): number[] {
  const select = orderStatistics(data)
  const n = select.count
  if (n === 0) throw new Error('The segmentation channel contains no finite pixels')
  return qs.map((percent) => {
    const q = percent / 100
    // numpy's "linear" method: virtual index (n - 1) * q; at or past the
    // last index both neighbours are the last value.
    const virtual = (n - 1) * q
    const previous = virtual >= n - 1 ? n - 1 : Math.floor(virtual)
    const next = virtual >= n - 1 ? n - 1 : previous + 1
    const gamma = virtual - previous
    // sam_prompt_worker works on image.astype(float32), so the neighbours and
    // their difference are float32; the interpolation itself is float64.
    // (A no-op for 8- and 16-bit planes, whose values float32 holds exactly.)
    const a = Math.fround(select.at(previous))
    const b = Math.fround(select.at(next))
    // numpy's _lerp: interpolate from the nearer end for gamma >= 0.5.
    const difference = Math.fround(b - a)
    return gamma >= 0.5 ? b - difference * (1 - gamma) : a + difference * gamma
  })
}

/** Sorted access to the finite values without materialising a sorted copy when avoidable. */
function orderStatistics(data: PixelArray): { count: number; at: (rank: number) => number } {
  if (data instanceof Uint8Array || data instanceof Uint16Array) {
    const histogram = new Float64Array(data instanceof Uint8Array ? 256 : 65536)
    for (let index = 0; index < data.length; index++) histogram[data[index]] += 1
    const cumulative = new Float64Array(histogram.length)
    let total = 0
    for (let value = 0; value < histogram.length; value++) {
      total += histogram[value]
      cumulative[value] = total
    }
    return {
      count: data.length,
      at(rank) {
        // First value whose cumulative count exceeds the rank.
        let low = 0
        let high = cumulative.length - 1
        while (low < high) {
          const middle = (low + high) >> 1
          if (cumulative[middle] > rank) high = middle
          else low = middle + 1
        }
        return low
      },
    }
  }
  const finite = Float64Array.from(data).filter(Number.isFinite).sort()
  return { count: finite.length, at: (rank) => finite[rank] }
}

/** sam_prompt_worker's stretch: clip((v - lower) / (upper - lower), 0, 1) * 255, truncated. */
export function stretchToUint8(data: PixelArray, percentileRange: readonly [number, number]): Uint8Array {
  let [lower, upper] = percentiles(data, percentileRange)
  // numpy promotes float32 pixels against the float64 percentiles, so the
  // stretch runs in float64. The flat-image fallback takes Python floats from
  // min()/max(), which NEP 50 treats as weak: that stretch stays float32.
  let float32 = false
  if (upper <= lower) {
    let min = Infinity
    let max = -Infinity
    for (let index = 0; index < data.length; index++) {
      const value = Math.fround(data[index])
      if (!Number.isFinite(value)) continue
      if (value < min) min = value
      if (value > max) max = value
    }
    ;[lower, upper, float32] = [min, max, true]
  }
  if (upper <= lower) throw new Error('The segmentation channel has no intensity variation')
  const round = float32 ? Math.fround : (value: number) => value
  const out = new Uint8Array(data.length)
  const span = round(upper - lower)
  for (let index = 0; index < data.length; index++) {
    let value = Math.fround(data[index]) // astype(float32)
    // nan_to_num(nan=lower, posinf=upper, neginf=lower)
    if (Number.isNaN(value) || value === -Infinity) value = lower
    else if (value === Infinity) value = upper
    const unit = Math.min(Math.max(round(round(value - lower) / span), 0), 1)
    out[index] = Math.trunc(round(unit * 255))
  }
  return out
}

// --- 2. Pillow bilinear resize -------------------------------------------------

/** Pillow's fixed-point precision for 8-bit images (Resample.c PRECISION_BITS). */
const PRECISION_BITS = 32 - 8 - 2

type Coefficients = { bounds: Int32Array; weights: Int32Array; size: number }

/**
 * Pillow's precompute_coeffs + normalize_coeffs_8bpc for the bilinear
 * (triangle) filter, which widens with the scale when shrinking.
 */
function coefficients(inSize: number, outSize: number): Coefficients {
  const scale = inSize / outSize
  const filterScale = Math.max(scale, 1)
  const support = 1 * filterScale
  const size = Math.ceil(support) * 2 + 1
  const bounds = new Int32Array(outSize * 2)
  const weights = new Int32Array(outSize * size)
  const kernel = new Float64Array(size)
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale
    const inverse = 1 / filterScale
    const xmin = Math.max(Math.trunc(center - support + 0.5), 0)
    const xmax = Math.min(Math.trunc(center + support + 0.5), inSize) - xmin
    let total = 0
    for (let x = 0; x < xmax; x++) {
      const distance = Math.abs((x + xmin - center + 0.5) * inverse)
      const weight = distance < 1 ? 1 - distance : 0
      kernel[x] = weight
      total += weight
    }
    for (let x = 0; x < size; x++) {
      const weight = x < xmax && total !== 0 ? kernel[x] / total : 0
      weights[xx * size + x] = Math.trunc(weight < 0 ? -0.5 + weight * 2 ** PRECISION_BITS : 0.5 + weight * 2 ** PRECISION_BITS)
    }
    bounds[xx * 2] = xmin
    bounds[xx * 2 + 1] = xmax
  }
  return { bounds, weights, size }
}

function clip8(sum: number): number {
  const value = sum >> PRECISION_BITS
  return value < 0 ? 0 : value > 255 ? 255 : value
}

/** Pillow Image.resize(BILINEAR) of one 8-bit plane: horizontal pass, then vertical. */
export function resizeBilinear(source: Uint8Array, width: number, height: number, outWidth: number, outHeight: number): Uint8Array {
  const horizontal = coefficients(width, outWidth)
  const vertical = coefficients(height, outHeight)
  const half = 1 << (PRECISION_BITS - 1)

  // Pillow only resamples the rows the vertical pass reads.
  const firstRow = vertical.bounds[0]
  const lastRow = vertical.bounds[outHeight * 2 - 2] + vertical.bounds[outHeight * 2 - 1]
  const tempHeight = lastRow - firstRow
  const temp = new Uint8Array(outWidth * tempHeight)
  for (let y = 0; y < tempHeight; y++) {
    const row = (y + firstRow) * width
    for (let xx = 0; xx < outWidth; xx++) {
      const xmin = horizontal.bounds[xx * 2]
      const xmax = horizontal.bounds[xx * 2 + 1]
      const offset = xx * horizontal.size
      let sum = half
      for (let x = 0; x < xmax; x++) sum += source[row + x + xmin] * horizontal.weights[offset + x]
      temp[y * outWidth + xx] = clip8(sum)
    }
  }

  const out = new Uint8Array(outWidth * outHeight)
  for (let yy = 0; yy < outHeight; yy++) {
    const ymin = vertical.bounds[yy * 2] - firstRow
    const ymax = vertical.bounds[yy * 2 + 1]
    const offset = yy * vertical.size
    for (let xx = 0; xx < outWidth; xx++) {
      let sum = half
      for (let y = 0; y < ymax; y++) sum += temp[(y + ymin) * outWidth + xx] * vertical.weights[offset + y]
      out[yy * outWidth + xx] = clip8(sum)
    }
  }
  return out
}

// --- 3. normalise and pad ------------------------------------------------------

/**
 * The encoder input [1, 3, L, L]: (pixel - mean) / std in float32 (torch's
 * uint8 - float32 tensor arithmetic), zeros in the padding.
 */
export function modelInput(
  rgb: readonly [Uint8Array, Uint8Array, Uint8Array],
  width: number,
  height: number,
  recipe: SamInputRecipe,
): Float32Array {
  const side = recipe.longestSide
  const tensor = new Float32Array(3 * side * side)
  for (let channel = 0; channel < 3; channel++) {
    const mean = Math.fround(recipe.pixelMean[channel])
    const std = Math.fround(recipe.pixelStd[channel])
    const plane = rgb[channel]
    const base = channel * side * side
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        tensor[base + y * side + x] = Math.fround(Math.fround(plane[y * width + x] - mean) / std)
      }
    }
  }
  return tensor
}

/**
 * The whole recipe for one or three source planes (one is replicated to RGB).
 * Returns the encoder tensor and the resized size the decoder's coordinates
 * are scaled to.
 */
export function prepareSamInput(planes: readonly PixelArray[], width: number, height: number, recipe: SamInputRecipe) {
  if (planes.length !== 1 && planes.length !== 3) throw new Error('A SAM model takes one or three input channels')
  const resized = preprocessShape(width, height, recipe.longestSide)
  const stretched = planes.map((plane) => stretchToUint8(plane, recipe.percentiles))
  const scaled = stretched.map((plane) => resizeBilinear(plane, width, height, resized.width, resized.height))
  const rgb = (scaled.length === 1 ? [scaled[0], scaled[0], scaled[0]] : scaled) as [Uint8Array, Uint8Array, Uint8Array]
  return { tensor: modelInput(rgb, resized.width, resized.height, recipe), inputSize: resized }
}
