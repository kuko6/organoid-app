import { COORDINATE_SYSTEM, type Layer } from '@deck.gl/core'
import { PathStyleExtension, type PathStyleExtensionProps } from '@deck.gl/extensions'
import { IconLayer, PathLayer, PolygonLayer, ScatterplotLayer } from '@deck.gl/layers'
import { useMemo } from 'react'
import { sweptDisc } from '../../core/annotations/brush'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import type { PromptPoint } from '../../core/segmentation/prompts'
import { usePreferences } from '../preferences/usePreferences'
import { overlayLayerId, type InteractionEvent, type PointerInfo } from '../viewer/overlay'
import type { Draft } from './annotationDocument'
import type { BrushCursor } from './useBrushEditing'
import type { OutlineLook } from './useOutlineLook'
import type { InsertionHandle, VertexHandle } from './useShapeEditing'

// Annotation overlays. Images hold a handful of objects, so every outline is
// one PathLayer row and nothing needs level-of-detail tricks. Committed
// geometry and the live drawing are memoised separately: a pointer sample
// only rebuilds the small live layers.

type Rgba = [number, number, number, number]

// Kept outlines and the click tool's box are in the outline colour (OutlineLook):
// 90% opaque, 100% when selected. Filled outlines also tint their inside,
// lightly enough for the image to show through.
const OUTLINE_ALPHA = 230
const FILL_ALPHA = 46
const FILL_ALPHA_SELECTED = 77
const DRAFT: Rgba = [255, 214, 10, 255]
const HANDLE_FILL: Rgba = [250, 250, 250, 250]
const HANDLE_OUTLINE: Rgba = [20, 158, 255, 255]
const TRANSPARENT: Rgba = [0, 0, 0, 0]
// The brush's ring: light on a dark casing, so it shows on any image. It is
// dashed while the brush takes away, so the two don't differ by colour alone.
const BRUSH_RING: Rgba = [250, 250, 250, 255]
const BRUSH_CASING: Rgba = [10, 10, 12, 200]
const PROMPT_POSITIVE: Rgba = [61, 220, 132, 255]
const PROMPT_NEGATIVE: Rgba = [255, 90, 90, 255]
// Colour-blind mode (the tokens' Colour-blind safe prompt colours): white and
// deep orange, told apart by lightness, with + and − marks.
const PROMPT_POSITIVE_SAFE: Rgba = [255, 255, 255, 255]
const PROMPT_NEGATIVE_SAFE: Rgba = [230, 92, 0, 255]
const PROMPT_OUTLINE: Rgba = [10, 10, 12, 230]

/**
 * The + and − marks as icons, drawn on the centre of their square: text
 * glyphs centre on the line box, not the glyph, so a "+" sits off the dot's
 * centre. White masks, tinted when drawn; deck.gl fetches them, which the
 * CSP allows for data: URLs (vite.config.ts).
 */
function markIcon(id: string, path: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><path d="${path}" stroke="white" stroke-width="3.5" stroke-linecap="round"/></svg>`
  return { id, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width: 48, height: 48, anchorY: 24, mask: true }
}
const MARK_INCLUDE = markIcon('include', 'M6 12H18M12 6V18')
const MARK_EXCLUDE = markIcon('exclude', 'M6 12H18')

/** Overlays always draw on top of the image and never occlude each other. */
const OVERLAY_PARAMETERS = { depthCompare: 'always' as const, depthWriteEnabled: false }

/** Shared by every overlay layer: image pixel coordinates, drawn over the image. */
export const OVERLAY_LAYER_PROPS = {
  coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
  parameters: OVERLAY_PARAMETERS,
}

const dashed = [new PathStyleExtension({ dash: true })]

type Path = { path: Point[]; color: Rgba }
type Box = [number, number, number, number]

const boxPath = ([x0, y0, x1, y1]: Box): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
]

/** PathLayer draws open paths; repeat the first point to close an outline. */
const closed = (points: readonly Point[]): Point[] => [...points, points[0]]

type PromptPointInfo = PointerInfo<{ index: number }>
export type PromptPointHandlers = {
  onHover: (info: PromptPointInfo) => void
  onClick: (info: PromptPointInfo, event: InteractionEvent) => boolean
  onDragStart: (info: PromptPointInfo, event: InteractionEvent) => boolean
  onDrag: (info: PointerInfo, event: InteractionEvent) => boolean
  onDragEnd: (info: PointerInfo, event: InteractionEvent) => boolean
}

export type EditLayerHandlers = {
  body: { onHover: (info: PointerInfo) => void; onDragStart: (info: PointerInfo, event: InteractionEvent) => boolean }
  edge: { onHover: (info: PointerInfo) => void; onClick: (info: PointerInfo, event: InteractionEvent) => boolean }
  vertex: {
    onHover: (info: PointerInfo) => void
    onDragStart: (info: PointerInfo<VertexHandle>, event: InteractionEvent) => boolean
    onClick: (info: PointerInfo<VertexHandle>, event: InteractionEvent) => boolean
  }
  onDrag: (info: PointerInfo, event: InteractionEvent) => boolean
  onDragEnd: (info: PointerInfo, event: InteractionEvent) => boolean
}

export function useAnnotationLayers(args: {
  objects: readonly AnnotationObject[]
  draft: Draft | null
  selectedId: string | null
  /** Colour and style of the kept outlines. Hidden ones leave only the selected object, so it can still be found and edited. */
  look: OutlineLook
  /** The outline being drawn, and the polygon's next-edge preview point. */
  live: { tool: 'freehand' | 'polygon' | null; points: Point[]; hover: Point | null }
  /** A click on the drawing's first point (true when it closed the outline). */
  onStartPointClick: (info: PointerInfo<{ index: number }>, event: InteractionEvent) => boolean
  /**
   * Click-tool prompts, the box being dragged, and (while the tool is
   * active) the hovered point and handlers that make points editable.
   */
  prompts: {
    points: readonly PromptPoint[]
    box: Box | null
    liveBox: Box | null
    hovered: number | null
    handlers: PromptPointHandlers | null
  }
  /** Where the Brush tool would reshape an outline, else null. */
  brush: BrushCursor | null
  /** Present while the selected outline is editable (Edit tool). */
  editing: {
    shape: { id: string; points: Point[] }
    vertices: VertexHandle[]
    insertion: InsertionHandle | null
    handlers: EditLayerHandlers
  } | null
}): Layer[] {
  const { objects, draft, selectedId, live, editing, onStartPointClick, prompts, look, brush } = args
  const { colourBlind } = usePreferences()
  const { colour: outline, filled, hidden } = look

  const outlines = useMemo(() => {
    type Outline = Path & { selected: boolean }
    const paths: Outline[] = objects
      .filter((object) => !hidden || object.id === selectedId)
      .map((object) => {
        const selected = object.id === selectedId
        return { path: closed(object.points), color: [...outline, selected ? 255 : OUTLINE_ALPHA], selected }
      })
    const layers: Layer[] = []
    if (filled) {
      layers.push(
        new PolygonLayer<Outline>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-fills'),
          data: paths,
          stroked: false,
          getPolygon: (datum) => datum.path,
          getFillColor: (datum) => [...outline, datum.selected ? FILL_ALPHA_SELECTED : FILL_ALPHA],
        }),
      )
    }
    layers.push(
      new PathLayer<Outline>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-outlines'),
        data: paths,
        getPath: (datum) => datum.path,
        getColor: (datum) => datum.color,
        getWidth: (datum) => (datum.selected ? 2.5 : 1.5),
        widthUnits: 'pixels',
      }),
    )
    if (draft) {
      layers.push(
        new PathLayer<Path, PathStyleExtensionProps<Path>>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-draft'),
          data: [{ path: closed(draft.points), color: DRAFT }],
          getPath: (datum) => datum.path,
          getColor: DRAFT,
          getWidth: draft.id === selectedId ? 2.5 : 2,
          widthUnits: 'pixels',
          getDashArray: [5, 3],
          dashJustified: true,
          extensions: dashed,
        }),
      )
    }
    return layers
  }, [objects, draft, selectedId, outline, filled, hidden])

  const drawing = useMemo(() => {
    const { tool, points, hover } = live
    if (points.length === 0) return []
    const path = tool === 'polygon' && hover ? [...points, hover] : points
    const layers: Layer[] = [
      new PathLayer<{ path: Point[] }>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-drawing'),
        data: [{ path }],
        getPath: (datum) => datum.path,
        getColor: DRAFT,
        getWidth: 2,
        widthUnits: 'pixels',
      }),
    ]
    // A freehand outline closes with a straight line back to its start:
    // dashed, it shows where Enter would close it.
    if (tool === 'freehand' && points.length >= 2) {
      layers.push(
        new PathLayer<{ path: Point[] }, PathStyleExtensionProps<{ path: Point[] }>>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-drawing-closing'),
          data: [{ path: [points[points.length - 1], points[0]] }],
          getPath: (datum) => datum.path,
          getColor: DRAFT,
          getWidth: 1.5,
          widthUnits: 'pixels',
          getDashArray: [5, 3],
          extensions: dashed,
        }),
      )
    }
    if (tool !== null) {
      // Every polygon point; of a freehand outline only its start, which
      // closes it when clicked.
      const handles = (tool === 'polygon' ? points : points.slice(0, 1)).map((position, index) => ({ index, position }))
      layers.push(
        new ScatterplotLayer<{ index: number; position: Point }>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-drawing-points'),
          data: handles,
          pickable: true,
          getPosition: (datum) => datum.position,
          // The first point grows once clicking it would close the outline.
          getRadius: (datum) => (datum.index === 0 && points.length >= 3 ? 5 : 3),
          radiusUnits: 'pixels',
          stroked: true,
          getFillColor: [24, 24, 24, 245],
          getLineColor: DRAFT,
          lineWidthUnits: 'pixels',
          getLineWidth: 1.5,
          onClick: onStartPointClick,
          updateTriggers: { getRadius: points.length },
        }),
      )
    }
    return layers
  }, [live, onStartPointClick])

  const edit = useMemo(() => {
    if (!editing) return []
    const { shape, vertices, insertion, handlers } = editing
    const layers: Layer[] = [
      // Invisible fill: dragging anywhere inside moves the outline.
      new PolygonLayer<{ points: Point[] }>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-edit-body'),
        data: [shape],
        pickable: true,
        stroked: false,
        getPolygon: (datum) => datum.points,
        getFillColor: TRANSPARENT,
        onHover: handlers.body.onHover,
        onDragStart: handlers.body.onDragStart,
        onDrag: handlers.onDrag,
        onDragEnd: handlers.onDragEnd,
      }),
      // A wide invisible stroke: a forgiving target for adding vertices.
      new PathLayer<{ points: Point[] }>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-edit-edge'),
        data: [shape],
        pickable: true,
        getPath: (datum) => closed(datum.points),
        getColor: TRANSPARENT,
        getWidth: 10,
        widthUnits: 'pixels',
        onHover: handlers.edge.onHover,
        onClick: handlers.edge.onClick,
      }),
    ]
    if (insertion) {
      layers.push(
        new ScatterplotLayer<InsertionHandle>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-edit-insertion'),
          data: [insertion],
          getPosition: (datum) => datum.position,
          getRadius: 2.6,
          radiusUnits: 'pixels',
          stroked: true,
          getFillColor: HANDLE_FILL,
          getLineColor: HANDLE_OUTLINE,
          lineWidthUnits: 'pixels',
          getLineWidth: 1.25,
        }),
      )
    }
    layers.push(
      new ScatterplotLayer<VertexHandle>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-edit-vertices'),
        data: vertices,
        pickable: true,
        getPosition: (datum) => datum.position,
        getRadius: 4,
        radiusUnits: 'pixels',
        stroked: true,
        getFillColor: HANDLE_FILL,
        getLineColor: HANDLE_OUTLINE,
        lineWidthUnits: 'pixels',
        getLineWidth: 1.5,
        onHover: handlers.vertex.onHover,
        onClick: handlers.vertex.onClick,
        onDragStart: handlers.vertex.onDragStart,
        onDrag: handlers.onDrag,
        onDragEnd: handlers.onDragEnd,
      }),
    )
    return layers
  }, [editing])

  const { points: promptPoints, box: promptBox, liveBox, hovered: hoveredPrompt, handlers: promptHandlers } = prompts
  const promptLayers = useMemo(() => {
    const layers: Layer[] = []
    const box = liveBox ?? promptBox
    if (box) {
      layers.push(
        new PathLayer<Path, PathStyleExtensionProps<Path>>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-prompt-box'),
          data: [{ path: boxPath(box), color: [...outline, 255] }],
          getPath: (datum) => datum.path,
          getColor: (datum) => datum.color,
          getWidth: 1.5,
          widthUnits: 'pixels',
          getDashArray: [4, 3],
          extensions: dashed,
        }),
      )
    }
    if (promptPoints.length > 0) {
      layers.push(
        new ScatterplotLayer<PromptPoint & { index: number }>({
          ...OVERLAY_LAYER_PROPS,
          id: overlayLayerId('annotation-prompt-points'),
          data: promptPoints.map((point, index) => ({ ...point, index })),
          getPosition: (point) => [point.x, point.y],
          // The hovered point grows: it will be grabbed, not a new one added. With
          // marks (colour-blind mode) every point is a little larger to hold them.
          getRadius: (point) => (point.index === hoveredPrompt ? 6.5 : 5) + (colourBlind ? 1 : 0),
          updateTriggers: { getRadius: [hoveredPrompt, colourBlind], getFillColor: colourBlind },
          radiusUnits: 'pixels',
          pickable: promptHandlers !== null,
          onHover: promptHandlers?.onHover,
          onClick: promptHandlers?.onClick,
          onDragStart: promptHandlers?.onDragStart,
          onDrag: promptHandlers?.onDrag,
          onDragEnd: promptHandlers?.onDragEnd,
          stroked: true,
          getFillColor: (point) =>
            colourBlind
              ? point.positive
                ? PROMPT_POSITIVE_SAFE
                : PROMPT_NEGATIVE_SAFE
              : point.positive
                ? PROMPT_POSITIVE
                : PROMPT_NEGATIVE,
          getLineColor: PROMPT_OUTLINE,
          lineWidthUnits: 'pixels',
          getLineWidth: 1.5,
        }),
      )
      if (colourBlind) {
        layers.push(
          new IconLayer<PromptPoint>({
            ...OVERLAY_LAYER_PROPS,
            id: overlayLayerId('annotation-prompt-marks'),
            data: [...promptPoints],
            getPosition: (point) => [point.x, point.y],
            getIcon: (point) => (point.positive ? MARK_INCLUDE : MARK_EXCLUDE),
            getColor: PROMPT_OUTLINE,
            getSize: 12,
            sizeUnits: 'pixels',
            // The marks only label: the points under them take the pointer.
            pickable: false,
          }),
        )
      }
    }
    return layers
  }, [promptPoints, promptBox, liveBox, hoveredPrompt, promptHandlers, colourBlind, outline])

  const brushRing = useMemo(() => {
    if (!brush) return []
    const ring = closed(sweptDisc(brush.position, brush.position, brush.radius))
    type Ring = Path & { width: number }
    return [
      new PathLayer<Ring, PathStyleExtensionProps<Ring>>({
        ...OVERLAY_LAYER_PROPS,
        id: overlayLayerId('annotation-brush'),
        data: [
          { path: ring, color: BRUSH_CASING, width: 3.5 },
          { path: ring, color: BRUSH_RING, width: 1.5 },
        ],
        getPath: (datum) => datum.path,
        getColor: (datum) => datum.color,
        getWidth: (datum) => datum.width,
        widthUnits: 'pixels',
        // [0, 0] draws a solid line.
        getDashArray: brush.mode === 'remove' ? [3, 2] : [0, 0],
        extensions: dashed,
      }),
    ]
  }, [brush])

  return useMemo(
    () => [...outlines, ...edit, ...drawing, ...promptLayers, ...brushRing],
    [outlines, edit, drawing, promptLayers, brushRing],
  )
}
