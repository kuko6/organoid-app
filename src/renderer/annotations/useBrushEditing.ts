import { useCallback, useEffect, useRef, useState } from 'react'
import { brushStep, brushTarget, finishBrushed, type BrushMode } from '../../core/annotations/brush'
import { distance, type ImageSize } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import { claim, isSecondaryButton, pointOf, type InteractionEvent, type PointerInfo } from '../viewer/overlay'
import type { BrushSize } from './brushSize'
import type { EditableShape } from './useShapeEditing'

/** The pointer must move this share of the radius before the outline is recomputed. */
const MIN_STEP = 0.15

/** The brush where it would act: drawn as a ring on the image. */
export type BrushCursor = { position: Point; radius: number; mode: BrushMode }

type Stroke = {
  shapeId: string
  before: Point[]
  working: Point[]
  last: Point
  mode: BrushMode
  /** Image px, fixed for the stroke. */
  radius: number
  changed: boolean
}

/**
 * The Brush tool: reshapes an outline with a round brush. A drag that starts
 * inside an outline pushes its edge out; one that starts outside pushes in
 * the edge of the nearest outline (`core/annotations/brush.ts`). The outline
 * a stroke works on becomes the selection, so no outline has to be selected
 * first. The ring shows what a drag from there would do.
 *
 * A stroke is one undo step. An interrupted one (window blur, another tool,
 * its outline gone) puts the outline back, and one that changed nothing
 * leaves no step.
 */
export function useBrushEditing(args: {
  enabled: boolean
  /**
   * The brush's width in image px, so a stroke does the same at any zoom
   * (its ring looks larger zoomed in). A stroke keeps the size it started with.
   */
  size: BrushSize
  /** The open image's size: outlines stay on it. */
  image: ImageSize | null
  /** The outlines the brush may reshape, the draft first. */
  shapes: readonly EditableShape[]
  onSelect: (id: string) => void
  onPreview: (id: string, points: Point[]) => void
  onCommit: (id: string, before: Point[]) => void
  onRestore: (id: string, before: Point[]) => void
}) {
  const { enabled, size, image, shapes, onSelect, onPreview, onCommit, onRestore } = args
  const stroke = useRef<Stroke | null>(null)
  const [cursor, setCursor] = useState<BrushCursor | null>(null)
  const [stroking, setStroking] = useState(false)
  /** Where the pointer last hovered, so a new size shows on the ring before it moves. */
  const hovered = useRef<PointerInfo | null>(null)

  const finish = useCallback(
    (commit: boolean) => {
      const current = stroke.current
      stroke.current = null
      setStroking(false)
      if (!current?.changed) return
      const finished = commit ? finishBrushed(current.working, current.radius) : null
      if (!finished) {
        onRestore(current.shapeId, current.before)
        return
      }
      onPreview(current.shapeId, finished)
      onCommit(current.shapeId, current.before)
    },
    [onPreview, onCommit, onRestore],
  )

  // Leaving the tool, or losing the outline (undo, delete, another image),
  // mid-stroke cancels it.
  useEffect(() => {
    const current = stroke.current
    if (current && (!enabled || !shapes.some((shape) => shape.id === current.shapeId))) finish(false)
    if (!enabled) setCursor(null)
  }, [enabled, shapes, finish])

  useEffect(() => {
    const cancel = () => finish(false)
    window.addEventListener('blur', cancel)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [finish])

  /** The brush at this pointer position and the outline a drag from here would reshape. */
  const brushAt = (info: PointerInfo) => {
    const position = pointOf(info)
    const target = enabled && position ? brushTarget(position, shapes) : null
    if (!position || !target) return null
    return { shape: target.shape, cursor: { position, radius: size / 2, mode: target.mode } }
  }

  // Resized from the keyboard or the dock: redraw the ring where it is. Only
  // the size is watched; the pointer's next move picks up anything else.
  useEffect(() => {
    if (!stroke.current && hovered.current) setCursor(brushAt(hovered.current)?.cursor ?? null)
  }, [size])

  /** Brushes from the last position to `point`. */
  const moveTo = (point: Point, force: boolean) => {
    const current = stroke.current
    if (!current) return
    setCursor({ position: point, radius: current.radius, mode: current.mode })
    if (!force && distance(point, current.last) < MIN_STEP * current.radius) return
    const next = brushStep(current.working, current.last, point, current.radius, current.mode, image)
    current.last = point
    if (next === current.working) return
    current.working = next
    current.changed = true
    onPreview(current.shapeId, next)
  }

  const onHover = (info: PointerInfo) => {
    hovered.current = info
    if (!stroke.current) setCursor(brushAt(info)?.cursor ?? null)
  }

  const onDragStart = (info: PointerInfo, event: InteractionEvent) => {
    if (isSecondaryButton(event)) return
    const start = brushAt(info)
    if (!start) return
    claim(event)
    const { shape, cursor: at } = start
    onSelect(shape.id)
    stroke.current = {
      shapeId: shape.id,
      before: shape.points,
      working: shape.points,
      last: at.position,
      mode: at.mode,
      radius: at.radius,
      changed: false,
    }
    setStroking(true)
    moveTo(at.position, true)
  }

  const onDrag = (info: PointerInfo, event: InteractionEvent) => {
    const point = pointOf(info)
    if (!stroke.current || !point) return
    claim(event)
    moveTo(point, false)
  }

  const onDragEnd = (info: PointerInfo, event: InteractionEvent) => {
    if (!stroke.current) return
    claim(event)
    const point = pointOf(info)
    if (point) moveTo(point, true)
    finish(true)
  }

  return {
    /** Where the brush would act, or is acting; null when there is nothing to reshape. */
    cursor: enabled ? cursor : null,
    stroking,
    handlers: { onHover, onDragStart, onDrag, onDragEnd },
  }
}
