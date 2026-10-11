import { COORDINATE_SYSTEM, type Layer } from '@deck.gl/core'
import { PathStyleExtension, type PathStyleExtensionProps } from '@deck.gl/extensions'
import { PathLayer, PolygonLayer, ScatterplotLayer } from '@deck.gl/layers'
import { useMemo } from 'react'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import { isMeasuredClass } from '../../core/settings/classes'
import type { Settings } from '../../core/settings/schema'
import { hexToRgb } from '../color'
import type { PromptPoint } from '../../core/segmentation/prompts'
import { overlayLayerId, type InteractionEvent, type PointerInfo } from '../viewer/overlay'
import type { Draft } from './annotationDocument'
import type { InsertionHandle, VertexHandle } from './useShapeEditing'

// Annotation overlays. Images hold a handful of objects, so every outline is
// one PathLayer row and nothing needs level-of-detail tricks. Committed
// geometry and the live drawing are memoised separately: a pointer sample
// only rebuilds the small live layers.

type Rgba = [number, number, number, number]

/** Objects of a class the settings don't list. */
const OUTLINE = '#8ee2fa'
const DRAFT: Rgba = [255, 214, 10, 255]
const HANDLE_FILL: Rgba = [250, 250, 250, 250]
const HANDLE_OUTLINE: Rgba = [20, 158, 255, 255]
const TRANSPARENT: Rgba = [0, 0, 0, 0]
const PROMPT_POSITIVE: Rgba = [61, 220, 132, 255]
const PROMPT_NEGATIVE: Rgba = [255, 90, 90, 255]
const PROMPT_OUTLINE: Rgba = [10, 10, 12, 230]
const PROMPT_BOX: Rgba = [142, 226, 250, 255]

/** Overlays always draw on top of the image and never occlude each other. */
const OVERLAY_PARAMETERS = { depthCompare: 'always' as const, depthWriteEnabled: false }

const COMMON = {
  coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
  parameters: OVERLAY_PARAMETERS,
}

const dashed = [new PathStyleExtension({ dash: true })]

type Path = { path: Point[]; color: Rgba }
type Outline = Path & { selected: boolean; dashed: boolean }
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
  /** Outlines take their class's colour; unmeasured classes are dashed. */
  classes: Settings['segmentation']['classes']
  draft: Draft | null
  selectedId: string | null
  /** The outline being drawn, and the polygon's next-edge preview point. */
  live: { tool: 'freehand' | 'polygon' | null; points: Point[]; hover: Point | null }
  onPolygonVertexClick: (info: PointerInfo<{ index: number }>, event: InteractionEvent) => boolean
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
  /** Present while the selected outline is editable (Edit tool). */
  editing: {
    shape: { id: string; points: Point[] }
    vertices: VertexHandle[]
    insertion: InsertionHandle | null
    handlers: EditLayerHandlers
  } | null
}): Layer[] {
  const { objects, classes, draft, selectedId, live, editing, onPolygonVertexClick, prompts } = args

  const outlines = useMemo(() => {
    const outlines: Outline[] = objects.map((object) => {
      const selected = object.id === selectedId
      const color = hexToRgb(classes.find((each) => each.name === object.class)?.color ?? OUTLINE)
      return { path: closed(object.points), color: [...color, selected ? 255 : 230], selected, dashed: !isMeasuredClass(classes, object.class) }
    })
    const layers: Layer[] = [
      new PathLayer<Outline, PathStyleExtensionProps<Outline>>({
        ...COMMON,
        id: overlayLayerId('annotation-outlines'),
        data: outlines,
        getPath: (datum) => datum.path,
        getColor: (datum) => datum.color,
        getWidth: (datum) => (datum.selected ? 2.5 : 1.5),
        widthUnits: 'pixels',
        // Solid for measured objects (a zero gap), dashed for excluded ones.
        getDashArray: (datum) => (datum.dashed ? [4, 3] : [1, 0]),
        dashJustified: true,
        extensions: dashed,
        updateTriggers: { getDashArray: [classes] },
      }),
    ]
    if (draft) {
      layers.push(
        new PathLayer<Path, PathStyleExtensionProps<Path>>({
          ...COMMON,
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
  }, [objects, classes, draft, selectedId])

  const drawing = useMemo(() => {
    const { tool, points, hover } = live
    if (points.length === 0) return []
    const path = tool === 'polygon' && hover ? [...points, hover] : points
    const layers: Layer[] = [
      new PathLayer<{ path: Point[] }>({
        ...COMMON,
        id: overlayLayerId('annotation-drawing'),
        data: [{ path }],
        getPath: (datum) => datum.path,
        getColor: DRAFT,
        getWidth: 2,
        widthUnits: 'pixels',
      }),
    ]
    if (tool === 'polygon') {
      layers.push(
        new ScatterplotLayer<{ index: number; position: Point }>({
          ...COMMON,
          id: overlayLayerId('annotation-polygon-points'),
          data: points.map((position, index) => ({ index, position })),
          pickable: true,
          getPosition: (datum) => datum.position,
          // The first point grows once clicking it would close the polygon.
          getRadius: (datum) => (datum.index === 0 && points.length >= 3 ? 5 : 3),
          radiusUnits: 'pixels',
          stroked: true,
          getFillColor: [24, 24, 24, 245],
          getLineColor: DRAFT,
          lineWidthUnits: 'pixels',
          getLineWidth: 1.5,
          onClick: onPolygonVertexClick,
          updateTriggers: { getRadius: points.length },
        }),
      )
    }
    return layers
  }, [live, onPolygonVertexClick])

  const edit = useMemo(() => {
    if (!editing) return []
    const { shape, vertices, insertion, handlers } = editing
    const layers: Layer[] = [
      // Invisible fill: dragging anywhere inside moves the outline.
      new PolygonLayer<{ points: Point[] }>({
        ...COMMON,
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
        ...COMMON,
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
          ...COMMON,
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
        ...COMMON,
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
          ...COMMON,
          id: overlayLayerId('annotation-prompt-box'),
          data: [{ path: boxPath(box), color: PROMPT_BOX }],
          getPath: (datum) => datum.path,
          getColor: PROMPT_BOX,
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
          ...COMMON,
          id: overlayLayerId('annotation-prompt-points'),
          data: promptPoints.map((point, index) => ({ ...point, index })),
          getPosition: (point) => [point.x, point.y],
          // The hovered point grows: it will be grabbed, not a new one added.
          getRadius: (point) => (point.index === hoveredPrompt ? 6.5 : 5),
          updateTriggers: { getRadius: hoveredPrompt },
          radiusUnits: 'pixels',
          pickable: promptHandlers !== null,
          onHover: promptHandlers?.onHover,
          onClick: promptHandlers?.onClick,
          onDragStart: promptHandlers?.onDragStart,
          onDrag: promptHandlers?.onDrag,
          onDragEnd: promptHandlers?.onDragEnd,
          stroked: true,
          getFillColor: (point) => (point.positive ? PROMPT_POSITIVE : PROMPT_NEGATIVE),
          getLineColor: PROMPT_OUTLINE,
          lineWidthUnits: 'pixels',
          getLineWidth: 1.5,
        }),
      )
    }
    return layers
  }, [promptPoints, promptBox, liveBox, hoveredPrompt, promptHandlers])

  return useMemo(
    () => [...outlines, ...edit, ...drawing, ...promptLayers],
    [outlines, edit, drawing, promptLayers],
  )
}
