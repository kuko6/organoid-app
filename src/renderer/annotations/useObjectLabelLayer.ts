import type { Layer } from '@deck.gl/core'
import { TextLayer } from '@deck.gl/layers'
import { useMemo } from 'react'
import type { AnnotationObject } from '../../core/annotations/types'
import { overlayLayerId } from '../viewer/overlay'
import { objectLabels, type ObjectLabel } from './objectLabels'
import { OVERLAY_LAYER_PROPS } from './useAnnotationLayers'

type Rgba = [number, number, number, number]

// The design system's object labels (AnnotationStyles): a dark pill with
// light text, the selected one filled in the outline colour. deck.gl takes
// RGBA, so the tokens' values are repeated here as the other overlay colours are.
const PILL: Rgba = [0, 0, 0, 255] // stage
const TEXT: Rgba = [242, 242, 244, 255] // on-stage
const PILL_SELECTED: Rgba = [142, 226, 250, 255] // outline
const TEXT_SELECTED: Rgba = [4, 19, 26, 255] // float-on-accent (Dark); the pill is on the image in every theme

/** The objects' numbers on their outlines, while `visible` (the Measurements panel is open). */
export function useObjectLabelLayer(
  objects: readonly AnnotationObject[] | null,
  selectedId: string | null,
  visible: boolean,
): Layer[] {
  return useMemo(() => {
    if (!visible || !objects || objects.length === 0) return []
    const fontFamily = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'sans-serif'
    return [
      new TextLayer<ObjectLabel>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('object-labels'),
        data: objectLabels(objects, selectedId),
        getPosition: (label) => label.position,
        getText: (label) => label.text,
        getColor: (label) => (label.selected ? TEXT_SELECTED : TEXT),
        getSize: 10,
        sizeUnits: 'pixels',
        fontFamily,
        fontWeight: 600,
        characterSet: '0123456789',
        getTextAnchor: 'middle',
        getAlignmentBaseline: 'center',
        background: true,
        getBackgroundColor: (label) => (label.selected ? PILL_SELECTED : PILL),
        backgroundPadding: [5, 2],
        backgroundBorderRadius: 8,
        // Numbers only label: clicks reach the outlines under them.
        pickable: false,
        updateTriggers: { getColor: selectedId, getBackgroundColor: selectedId },
      }),
    ]
  }, [objects, selectedId, visible])
}
