import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clipOutline } from '../../core/annotations/clip'
import { pointInPolygon, type ImageSize } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import { NO_PROMPTS, type Prompts } from '../../core/segmentation/prompts'
import type { Settings } from '../../core/settings/schema'
import { pointOf, type InteractionEvent, type PointerInfo, type ViewerOverlay } from '../viewer/overlay'
import type { AnnotationDocument, AnnotationDocumentState } from './annotationDocument'
import type { BrushSize } from './brushSize'
import { useAnnotationLayers } from './useAnnotationLayers'
import { useBrushEditing } from './useBrushEditing'
import { useDrawing, type DrawingTool } from './useDrawing'
import type { OutlineLook } from './useOutlineLook'
import { usePromptInput } from './usePromptInput'
import { useShapeEditing, type EditableShape } from './useShapeEditing'
import { useTemporaryPan } from './useTemporaryPan'

export type AnnotationTool = 'edit' | 'prompt' | 'freehand' | 'polygon' | 'brush'

/**
 * The annotation tools for the open image: turns pointer input into document
 * changes and hands the viewer its overlay. Selection is local to this hook;
 * the document holds the data.
 *
 * Finishing a freehand or polygon outline makes it the draft, and so does a
 * model's answer to Click-tool prompts. Starting another outline, or the
 * first prompt of a new object, commits the previous draft first, so several
 * objects can be made in a row without pressing C. The prompts are part of
 * the document: keeping the draft or drawing another outline clears them, and
 * undo takes back one click with its outline.
 *
 * Outlines, kept or draft, are corrected with the Brush tool
 * (`useBrushEditing`) or, selected, by their vertices (`useShapeEditing`).
 *
 * With overlap "clip", every outline is kept out of the committed objects
 * when it becomes the draft, when an edit gesture ends and again on commit.
 * The outline being made or changed is the one that yields; one left with
 * nothing outside other objects is dropped (an edit is undone instead).
 */
export function useAnnotationTools(args: {
  document: AnnotationDocument | null
  state: AnnotationDocumentState | null
  tool: AnnotationTool
  /** The open image; changing it drops unfinished gestures and the selection. */
  imageKey: string | null
  /** Its size: outlines are kept on the image. */
  image: ImageSize | null
  /** Class given to committed objects. */
  objectClass: string
  overlap: Settings['segmentation']['overlap']
  /** How kept outlines are drawn, and whether they are hidden. */
  look: OutlineLook
  /** The Brush tool's width on screen. */
  brushSize: BrushSize
}) {
  const { document, state, tool, imageKey, image, objectClass, overlap } = args
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => setSelectedId(null), [imageKey])

  const drawingTool: DrawingTool | null = document && (tool === 'freehand' || tool === 'polygon') ? tool : null
  // Space-panning must not start mid-gesture; the gesture owners are created
  // after it, so they report through this ref.
  const gestureActive = useRef<() => boolean>(() => false)
  const panning = useTemporaryPan(document !== null, () => gestureActive.current())

  /** `points` kept out of the committed objects other than `id`; null when nothing is left. */
  const fit = useCallback(
    (points: Point[], id: string | null): Point[] | null => {
      if (!document || overlap !== 'clip') return points
      const others = document.getSnapshot().objects.filter((object) => object.id !== id)
      return clipOutline(points, others.map((object) => object.points))
    },
    [document, overlap],
  )
  /** Commits the draft, fitted once more: an edit may have moved an object into it. */
  const commit = useCallback(() => {
    const draft = document?.getSnapshot().draft
    if (!document || !draft) return null
    const fitted = fit(draft.points, draft.id)
    if (!fitted) {
      document.discardDraft()
      return null
    }
    if (fitted !== draft.points) document.previewPoints(draft.id, fitted)
    return document.commitDraft(objectClass)
  }, [document, fit, objectClass])
  const prompts = state?.prompts ?? NO_PROMPTS
  const promptInput = usePromptInput({
    active: document !== null && tool === 'prompt' && !panning,
    resetKey: imageKey,
    document,
    prompts,
    onStart: commit,
  })
  const onFinish = useCallback(
    (points: Point[], source: DrawingTool) => {
      if (!document) return
      // Committed first, so the new outline keeps out of it too.
      commit()
      const fitted = fit(points, null)
      if (fitted) setSelectedId(document.setDraft(fitted, source))
    },
    [document, commit, fit],
  )
  const drawing = useDrawing({ tool: drawingTool, panning, resetKey: imageKey, image, onFinish })

  const objects = state?.objects
  const draft = state?.draft ?? null
  const shapes = useMemo<EditableShape[]>(() => [...(draft ? [draft] : []), ...(objects ?? [])], [draft, objects])
  const onPreview = useCallback((id: string, points: Point[]) => document?.previewPoints(id, points), [document])
  const onCommit = useCallback(
    (id: string, before: Point[]) => {
      if (!document) return
      const { draft, objects } = document.getSnapshot()
      const points = draft?.id === id ? draft.points : objects.find((object) => object.id === id)?.points
      if (!points) return
      const fitted = fit(points, id)
      if (!fitted) {
        document.restorePoints(id, before)
        return
      }
      if (fitted !== points) document.previewPoints(id, fitted)
      document.commitPoints(id, before)
    },
    [document, fit],
  )
  const onRestore = useCallback((id: string, before: Point[]) => document?.restorePoints(id, before), [document])
  const editing = useShapeEditing({
    enabled: document !== null && tool === 'edit' && !panning,
    image,
    shapes,
    selectedId,
    onSelect: setSelectedId,
    onPreview,
    onCommit,
    onRestore,
  })
  // Hidden outlines can't be brushed: only what shows (the draft, the selection).
  const { hidden } = args.look
  const brushable = useMemo(
    () => (hidden ? shapes.filter((shape) => shape.id === draft?.id || shape.id === selectedId) : shapes),
    [hidden, shapes, draft, selectedId],
  )
  const brush = useBrushEditing({
    enabled: document !== null && tool === 'brush' && !panning,
    size: args.brushSize,
    image,
    shapes: brushable,
    onSelect: setSelectedId,
    onPreview,
    onCommit,
    onRestore,
  })
  gestureActive.current = () => drawing.isStroking() || editing.dragging || brush.stroking

  const layers = useAnnotationLayers({
    objects: objects ?? [],
    draft,
    selectedId,
    look: args.look,
    brush: brush.cursor,
    live: { tool: drawingTool, points: drawing.livePoints, hover: drawing.hoverPoint },
    onStartPointClick: drawing.onStartPointClick,
    prompts: {
      points: prompts.points,
      box: prompts.box,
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

  /** Select and Brush tools: a click inside an outline selects it (the draft wins), elsewhere clears. */
  const selectAt = (info: PointerInfo) => {
    const point = pointOf(info)
    if (!point) return
    const hit = shapes.find((shape) => pointInPolygon(point, shape.points))
    setSelectedId(hit?.id ?? null)
  }

  // Drawing, prompt input and the brush each ignore drags that aren't theirs.
  const each =
    (...handlers: ((info: PointerInfo, event: InteractionEvent) => void)[]) =>
    (info: PointerInfo, event: InteractionEvent) =>
      handlers.forEach((handler) => handler(info, event))

  const overlay: ViewerOverlay = {
    layers,
    blockDragPan:
      !panning &&
      (drawingTool !== null ||
        tool === 'brush' ||
        promptInput.boxMode ||
        promptInput.pointState !== null ||
        editing.dragging ||
        editing.hover !== null),
    className: cursorClass({
      panning,
      hover: editing.hover,
      dragging: editing.dragging,
      precise: drawingTool !== null || tool === 'prompt' || tool === 'brush',
      promptPoint: promptInput.pointState,
    }),
    onClick: (info: PointerInfo, event: InteractionEvent) => {
      if (panning) return
      if (tool === 'edit' || tool === 'brush') selectAt(info)
      else if (tool === 'prompt') promptInput.handlers.onClick(info, event)
      else drawing.handlers.onClick(info, event)
    },
    onHover: (info: PointerInfo) => {
      drawing.handlers.onHover(info)
      brush.handlers.onHover(info)
    },
    onDragStart: each(drawing.handlers.onDragStart, promptInput.handlers.onDragStart, brush.handlers.onDragStart),
    onDrag: each(drawing.handlers.onDrag, promptInput.handlers.onDrag, brush.handlers.onDrag),
    onDragEnd: each(drawing.handlers.onDragEnd, promptInput.handlers.onDragEnd, brush.handlers.onDragEnd),
    onContextMenu: promptInput.handlers.onContextMenu,
  }

  return {
    overlay,
    selectedId,
    /** Selects an object from outside the image (the measurement panel's table); null clears. */
    select: setSelectedId,
    /** Auto-outline's current clicks (prompts). */
    prompts,
    /** Points of the freehand strokes or polygon being drawn; 0 when nothing is in progress. */
    drawingPoints: drawing.livePoints.length,
    /** Counts moves, deletes and flips of existing prompt points. */
    promptEdits: promptInput.edits,
    /** A prompt point is being dragged (its position changes with every pointer move). */
    promptDragging: promptInput.pointState === 'drag',
    /** Shows a model's outline for the current prompts as the draft (replacing the previous answer). */
    showPromptResult(points: Point[], prompts: Prompts) {
      // The core kept the model's outline out of other objects' pixels;
      // this lays it exactly along their edges.
      const fitted = fit(points, null)
      if (document && fitted && document.getSnapshot().prompts === prompts) {
        setSelectedId(document.setPromptDraft(fitted, prompts))
      }
    },
    /**
     * C/Enter: commits the draft; its prompts go with it. C on an outline
     * being drawn closes it and keeps it in one go (Enter only closes it,
     * see workspaceCommands).
     */
    commitDraft: (): boolean => {
      if (drawing.finishOutline()) {
        commit()
        return true
      }
      return commit() !== null
    },
    /**
     * Esc: drop the outline being drawn, else the prompts (and the outline
     * they produced), else the draft, else the selection.
     */
    cancel(): boolean {
      if (drawing.cancel()) return true
      if (document?.clearPrompts()) return true
      if (document?.getSnapshot().draft) {
        document.discardDraft()
        return true
      }
      if (selectedId === null) return false
      setSelectedId(null)
      return true
    },
    /**
     * Backspace/Delete: remove the last polygon point or freehand stroke or (Click tool) take
     * back the last change to the prompts, as Undo would, else delete the
     * selected object or draft. The model's draft takes its prompts with it.
     */
    removeLast(): boolean {
      if (drawing.removeLast()) return true
      if (tool === 'prompt' && document?.undoPrompts()) return true
      if (!document || selectedId === null) return false
      document.deleteObject(selectedId)
      setSelectedId(null)
      return true
    },
    /** Enter: closes the outline being drawn. */
    finishOutline: drawing.finishOutline,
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
  /** A tool that places points or brushes: drawing, prompts and the brush get the crosshair. */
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
