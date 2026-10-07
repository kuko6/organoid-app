import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { pointInPolygon } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import { pointOf, type InteractionEvent, type PointerInfo, type ViewerOverlay } from '../viewer/overlay'
import type { AnnotationDocument, AnnotationDocumentState } from './annotationDocument'
import { useAnnotationLayers } from './useAnnotationLayers'
import { useDrawing, type DrawingTool } from './useDrawing'
import { useShapeEditing, type EditableShape } from './useShapeEditing'
import { useTemporaryPan } from './useTemporaryPan'

export type AnnotationTool = 'edit' | 'prompt' | 'freehand' | 'polygon'

/**
 * The annotation tools for the open image: turns pointer input into document
 * changes and hands the viewer its overlay. Selection is local to this hook;
 * the document holds the data.
 *
 * Finishing a freehand or polygon outline makes it the draft. Starting
 * another outline commits the previous draft first, so several objects can be
 * drawn in a row without pressing C.
 */
export function useAnnotationTools(args: {
  document: AnnotationDocument | null
  state: AnnotationDocumentState | null
  tool: AnnotationTool
  /** The open image; changing it drops unfinished gestures and the selection. */
  imageKey: string | null
  /** Class given to committed objects. */
  objectClass: string
}) {
  const { document, state, tool, imageKey, objectClass } = args
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => setSelectedId(null), [imageKey])

  const drawingTool: DrawingTool | null = document && (tool === 'freehand' || tool === 'polygon') ? tool : null
  // Space-panning must not start mid-gesture; the gesture owners are created
  // after it, so they report through this ref.
  const gestureActive = useRef<() => boolean>(() => false)
  const panning = useTemporaryPan(document !== null, () => gestureActive.current())

  const onFinish = useCallback(
    (points: Point[], source: DrawingTool) => {
      if (!document) return
      if (document.getSnapshot().draft) document.commitDraft(objectClass)
      setSelectedId(document.setDraft(points, source))
    },
    [document, objectClass],
  )
  const drawing = useDrawing({ tool: drawingTool, panning, resetKey: imageKey, onFinish })

  const objects = state?.objects
  const draft = state?.draft ?? null
  const shapes = useMemo<EditableShape[]>(() => [...(draft ? [draft] : []), ...(objects ?? [])], [draft, objects])
  const onPreview = useCallback((id: string, points: Point[]) => document?.previewPoints(id, points), [document])
  const onCommit = useCallback((id: string, before: Point[]) => document?.commitPoints(id, before), [document])
  const onRestore = useCallback((id: string, before: Point[]) => document?.restorePoints(id, before), [document])
  const editing = useShapeEditing({
    enabled: document !== null && tool === 'edit' && !panning,
    shapes,
    selectedId,
    onSelect: setSelectedId,
    onPreview,
    onCommit,
    onRestore,
  })
  gestureActive.current = () => drawing.isActive() || editing.dragging

  const layers = useAnnotationLayers({
    objects: objects ?? [],
    draft,
    selectedId,
    live: { tool: drawingTool, points: drawing.livePoints, hover: drawing.hoverPoint },
    onPolygonVertexClick: drawing.onPolygonVertexClick,
    editing: editing.selected
      ? {
          shape: editing.selected,
          vertices: editing.vertices,
          insertion: editing.insertion,
          handlers: {
            body: editing.body,
            edge: editing.edge,
            vertex: editing.vertex,
            onDrag: editing.onDrag,
            onDragEnd: editing.onDragEnd,
          },
        }
      : null,
  })

  /** Edit tool: a click inside an outline selects it (the draft wins), elsewhere clears. */
  const selectAt = (info: PointerInfo) => {
    const point = pointOf(info)
    if (!point) return
    const hit = shapes.find((shape) => pointInPolygon(point, shape.points))
    setSelectedId(hit?.id ?? null)
  }

  const overlay: ViewerOverlay = {
    layers,
    blockDragPan: !panning && (drawingTool !== null || editing.dragging || editing.hover !== null),
    className: cursorClass({ panning, hover: editing.hover, dragging: editing.dragging, drawing: drawingTool !== null }),
    onClick: (info: PointerInfo, event: InteractionEvent) => {
      if (panning) return
      if (tool === 'edit') selectAt(info)
      else drawing.handlers.onClick(info, event)
    },
    onHover: drawing.handlers.onHover,
    onDragStart: drawing.handlers.onDragStart,
    onDrag: drawing.handlers.onDrag,
    onDragEnd: drawing.handlers.onDragEnd,
  }

  return {
    overlay,
    selectedId,
    /** Esc: drop the outline being drawn, else the draft, else the selection. */
    cancel(): boolean {
      if (drawing.cancel()) return true
      if (document?.getSnapshot().draft) {
        document.discardDraft()
        return true
      }
      if (selectedId === null) return false
      setSelectedId(null)
      return true
    },
    /** Backspace/Delete: remove the last polygon point, else delete the selected object or draft. */
    removeLast(): boolean {
      if (drawing.removeLastPoint()) return true
      if (!document || selectedId === null) return false
      document.deleteObject(selectedId)
      setSelectedId(null)
      return true
    },
    finishPolygon: drawing.finishPolygon,
  }
}

/**
 * CSS class for the viewer's cursor (VivViewer ignores getCursor, see
 * app.css). Without one the cursor is the normal arrow.
 */
function cursorClass(state: {
  panning: boolean
  hover: 'body' | 'vertex' | null
  dragging: boolean
  drawing: boolean
}): string | undefined {
  if (state.panning) return 'tool-pan'
  // A vertex sits inside the outline, so it wins over the body.
  if (state.hover === 'vertex') return 'tool-vertex'
  if (state.hover === 'body' || state.dragging) return 'tool-move'
  if (state.drawing) return 'tool-draw'
  return undefined
}
