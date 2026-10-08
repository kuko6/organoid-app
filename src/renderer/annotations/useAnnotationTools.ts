import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { pointInPolygon } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import type { Prompts } from '../../core/segmentation/prompts'
import { pointOf, type InteractionEvent, type PointerInfo, type ViewerOverlay } from '../viewer/overlay'
import type { AnnotationDocument, AnnotationDocumentState } from './annotationDocument'
import { useAnnotationLayers } from './useAnnotationLayers'
import { useDrawing, type DrawingTool } from './useDrawing'
import { usePromptInput } from './usePromptInput'
import { useShapeEditing, type EditableShape } from './useShapeEditing'
import { useTemporaryPan } from './useTemporaryPan'

export type AnnotationTool = 'edit' | 'prompt' | 'freehand' | 'polygon'

/**
 * The annotation tools for the open image: turns pointer input into document
 * changes and hands the viewer its overlay. Selection is local to this hook;
 * the document holds the data.
 *
 * Finishing a freehand or polygon outline makes it the draft, and so does a
 * model's answer to Click-tool prompts. Starting another outline, or the
 * first prompt of a new object, commits the previous draft first, so several
 * objects can be made in a row without pressing C.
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

  const commitOpenDraft = useCallback(() => {
    if (document?.getSnapshot().draft) document.commitDraft(objectClass)
  }, [document, objectClass])
  const onFinish = useCallback(
    (points: Point[], source: DrawingTool) => {
      if (!document) return
      commitOpenDraft()
      setSelectedId(document.setDraft(points, source))
    },
    [document, commitOpenDraft],
  )
  const drawing = useDrawing({ tool: drawingTool, panning, resetKey: imageKey, onFinish })
  const promptInput = usePromptInput({
    active: document !== null && tool === 'prompt' && !panning,
    resetKey: imageKey,
    onStart: commitOpenDraft,
  })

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
    prompts: {
      points: promptInput.prompts.points,
      box: promptInput.prompts.box,
      liveBox: promptInput.liveBox,
      hovered: promptInput.hoveredPoint,
      handlers: tool === 'prompt' && !panning ? promptInput.pointHandlers : null,
    },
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

  // Drawing and prompt input each ignore drags that aren't theirs.
  const both =
    (first: (info: PointerInfo, event: InteractionEvent) => void, second: (info: PointerInfo, event: InteractionEvent) => void) =>
    (info: PointerInfo, event: InteractionEvent) => {
      first(info, event)
      second(info, event)
    }

  const overlay: ViewerOverlay = {
    layers,
    blockDragPan:
      !panning &&
      (drawingTool !== null ||
        promptInput.boxMode ||
        promptInput.pointState !== null ||
        editing.dragging ||
        editing.hover !== null),
    className: cursorClass({
      panning,
      hover: editing.hover,
      dragging: editing.dragging,
      precise: drawingTool !== null || tool === 'prompt',
      promptPoint: promptInput.pointState,
    }),
    onClick: (info: PointerInfo, event: InteractionEvent) => {
      if (panning) return
      if (tool === 'edit') selectAt(info)
      else if (tool === 'prompt') promptInput.handlers.onClick(info, event)
      else drawing.handlers.onClick(info, event)
    },
    onHover: drawing.handlers.onHover,
    onDragStart: both(drawing.handlers.onDragStart, promptInput.handlers.onDragStart),
    onDrag: both(drawing.handlers.onDrag, promptInput.handlers.onDrag),
    onDragEnd: both(drawing.handlers.onDragEnd, promptInput.handlers.onDragEnd),
    onContextMenu: promptInput.handlers.onContextMenu,
  }

  return {
    overlay,
    selectedId,
    /** The Click tool's current prompts. */
    prompts: promptInput.prompts,
    /** Counts moves, deletes and flips of existing prompt points. */
    promptEdits: promptInput.edits,
    /** Shows a model's outline for the current prompts as the draft (replacing the previous answer). */
    showPromptResult(points: Point[], prompts: Prompts) {
      if (document) setSelectedId(document.setDraft(points, 'prompt', prompts))
    },
    /** C/Enter: commits the draft; its prompts go with it. */
    commitDraft(): boolean {
      if (!document?.commitDraft(objectClass)) return false
      promptInput.clear()
      return true
    },
    /**
     * Esc: drop the outline being drawn, else the prompts (and the outline
     * they produced), else the draft, else the selection.
     */
    cancel(): boolean {
      if (drawing.cancel()) return true
      if (promptInput.clear()) {
        if (document?.getSnapshot().draft?.source === 'prompt') document.discardDraft()
        return true
      }
      if (document?.getSnapshot().draft) {
        document.discardDraft()
        return true
      }
      if (selectedId === null) return false
      setSelectedId(null)
      return true
    },
    /** Backspace/Delete: remove the last polygon point or prompt, else delete the selected object or draft. */
    removeLast(): boolean {
      if (drawing.removeLastPoint()) return true
      if (promptInput.removeLast()) return true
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
  /** A tool that places points: drawing and prompts get the crosshair. */
  precise: boolean
  /** A prompt point is under the pointer or being dragged. */
  promptPoint: 'hover' | 'drag' | null
}): string | undefined {
  if (state.panning) return 'tool-pan'
  if (state.promptPoint === 'drag') return 'tool-grabbing'
  if (state.promptPoint === 'hover') return 'tool-grab'
  // A vertex sits inside the outline, so it wins over the body.
  if (state.hover === 'vertex') return 'tool-vertex'
  if (state.hover === 'body' || state.dragging) return 'tool-move'
  if (state.precise) return 'tool-draw'
  return undefined
}
