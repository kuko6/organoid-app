import type { LoadedImage, PixelArray, PixelType } from '../../core/images/types'

// Viv reads pixels through "pixel sources". Viv publishes no stable type for
// them, so this is the subset its single-resolution ImageLayer uses: it calls
// getRaster once per selection whenever the source or selections change.

type Selection = { t: number; c: number; z: number }

export type PixelSource = {
  shape: [number, number, number, number, number]
  labels: ['t', 'c', 'z', 'y', 'x']
  dtype: PixelType
  tileSize: number
  meta: Record<string, never>
  getRaster(args: { selection: Selection }): Promise<{ data: PixelArray; width: number; height: number }>
}

/** A pixel source over planes the core already decoded. */
export function createPixelSource(image: LoadedImage): PixelSource {
  const { width, height, channels } = image
  return {
    shape: [1, channels.length, 1, height, width],
    labels: ['t', 'c', 'z', 'y', 'x'],
    dtype: image.pixelType,
    tileSize: Math.max(width, height),
    meta: {},
    async getRaster({ selection }) {
      const channel = channels[selection.c]
      if (!channel) throw new Error(`No channel ${selection.c}`)
      return { data: channel.data, width, height }
    },
  }
}

/**
 * Shown while no image is open, so the one long-lived viewer never unmounts.
 * With no selections Viv never reads from it.
 */
export const BLANK_SOURCE: PixelSource = createPixelSource({
  id: '',
  width: 1,
  height: 1,
  pixelType: 'Uint8',
  channels: [],
})
