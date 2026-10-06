// Image data as the core hands it to the renderer. Node-free so the renderer
// can import these types and constants.

/** Pixel types, named as Viv's `dtype` names them. Float64 is narrowed to Float32. */
export type PixelType = 'Uint8' | 'Uint16' | 'Uint32' | 'Int8' | 'Int16' | 'Int32' | 'Float32'

export type PixelArray =
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int8Array
  | Int16Array
  | Int32Array
  | Float32Array

/** Viv's shaders hold at most ten channels. */
export const MAX_CHANNELS = 10

/**
 * Images are shown as one texture per channel (Viv's single-resolution
 * ImageLayer), so each side must fit the GPU's texture limit. 16384 is the
 * common WebGL2 limit on desktop GPUs, Apple silicon included.
 */
export const MAX_IMAGE_SIDE = 16384

export type ImageChannel = {
  /** The configured channel label, or a fallback name when no channel rule matched. */
  label: string
  /** The channel name found inside the file (OME-XML), if any. */
  sourceName: string | null
  /** Row-major pixels, `width * height` long. */
  data: PixelArray
  /** Darkest and brightest pixel. */
  range: [number, number]
  /** Default display window (low and high percentile). */
  autoContrast: [number, number]
}

export type LoadedImage = {
  /** GroupedImage id. */
  id: string
  width: number
  height: number
  /** Shared by every channel (mixed files are converted to Float32). */
  pixelType: PixelType
  /** In settings order for one-file-per-channel images, file order otherwise. */
  channels: ImageChannel[]
}
