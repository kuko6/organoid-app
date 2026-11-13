import type { Layer } from '@deck.gl/core'
import { TextLayer } from '@deck.gl/layers'
import { useMemo } from 'react'
import type { AnnotationObject } from '../../core/annotations/types'
import { overlayLayerId } from '../viewer/overlay'
import { objectLabels, type ObjectLabel } from './objectLabels'
import { OVERLAY_LAYER_PROPS } from './useAnnotationLayers'
import type { OutlineLook } from './useOutlineLook'

type Rgba = [number, number, number, number]

// The design system's object labels (AnnotationStyles): a dark pill with
// light text, the selected one filled in the outline colour (OutlineLook). deck.gl takes RGBA, so the tokens' values are repeated
// here as the other overlay colours are.
const PILL: Rgba = [0, 0, 0, 255] // stage
const TEXT: Rgba = [242, 242, 244, 255] // on-stage

/**
 * The objects' numbers on their outlines, while `visible` (the Measurements
 * panel is open) and the outlines themselves are shown.
 */
export function useObjectLabelLayer(
  objects: readonly AnnotationObject[] | null,
  selectedId: string | null,
  visible: boolean,
  look: OutlineLook,
): Layer[] {
  return useMemo(() => {
    if (!visible || look.hidden || !objects || objects.length === 0) return []
    const pillSelected: Rgba = [...look.colour, 255]
    const textSelected: Rgba = [...look.onColour, 255]
    const fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif'
    return [
      new TextLayer<ObjectLabel>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('object-labels'),
        data: objectLabels(objects, selectedId),
        getPosition: (label) => label.position,
        getText: (label) => label.text,
        getColor: (label) => (label.selected ? textSelected : TEXT),
        getSize: 10,
        sizeUnits: 'pixels',
        fontFamily,
        fontWeight: 600,
        characterSet: '0123456789',
        getTextAnchor: 'middle',
        getAlignmentBaseline: 'center',
        background: true,
        getBackgroundColor: (label) => (label.selected ? pillSelected : PILL),
        backgroundPadding: [5, 2],
        backgroundBorderRadius: 8,
        // Numbers only label: clicks reach the outlines under them.
        pickable: false,
        updateTriggers: {
          getColor: [selectedId, look.onColour],
          getBackgroundColor: [selectedId, look.colour],
        },
      }),
    ]
  }, [objects, selectedId, visible, look])
}
