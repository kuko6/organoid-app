import { COORDINATE_SYSTEM, type Layer } from '@deck.gl/core'
import { BitmapLayer } from '@deck.gl/layers'
import { useMemo, useRef } from 'react'
import type { LoadedImage } from '../../core/images/types'
import type { Conversion } from '../../core/measurement/conversion'
import { hexToRgb } from '../lib/color'
import { overlayLayerId } from '../viewer/overlay'
import { highlightColor, highlightPixels } from './thresholdHighlight'

/** Highlight opacity: the image stays visible under it. */
const HIGHLIGHT_ALPHA = 150

/**
 * The threshold preview as a viewer layer: one channel's pixels at or above
 * `cutoff`, in the complement of the channel's display colour. Empty while
 * nothing is previewed.
 */
export function useThresholdHighlight(args: {
  image: LoadedImage | null
  preview: { channel: string; cutoff: number; color: string } | null
  conversion: Conversion
}): Layer[] {
  const { image, preview, conversion } = args
  const buffer = useRef<Uint8ClampedArray<ArrayBuffer> | undefined>(undefined)
  const channel = preview?.channel
  const cutoff = preview?.cutoff
  const color = preview?.color

  return useMemo(() => {
    const plane = image?.channels.find((candidate) => candidate.label === channel)
    if (!image || !plane || cutoff === undefined || color === undefined) return []
    const pixels = highlightPixels(plane, conversion, cutoff, [...highlightColor(hexToRgb(color)), HIGHLIGHT_ALPHA], buffer.current)
    buffer.current = pixels
    return [
      new BitmapLayer({
        id: overlayLayerId('threshold-highlight'),
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        // A new ImageData (over the reused buffer) makes deck upload the texture again.
        image: new ImageData(pixels, image.width, image.height),
        // [left, bottom, right, top]: row 0 at y = 0, like the image layer.
        bounds: [0, image.height, image.width, 0],
        textureParameters: { minFilter: 'nearest', magFilter: 'nearest' },
        parameters: { depthCompare: 'always', depthWriteEnabled: false },
        pickable: false,
      }),
    ]
  }, [image, channel, cutoff, color, conversion])
}
