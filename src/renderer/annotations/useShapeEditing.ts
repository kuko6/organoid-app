import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clampPoint, nearestEdge, translate, translateWithin, type ImageSize } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import { claim, hasAltKey, isSecondaryButton, pointOf, type InteractionEvent, type PointerInfo } from '../viewer/overlay'

/** Anything with an editable outline: committed objects and the draft. */
export type EditableShape = { id: string; points: Point[] }

export type VertexHandle = { shapeId: string; index: number; position: Point }
export type InsertionHandle = { shapeId: string; insertAt: number; position: Point }

type Gesture = { shapeId: string; vertex: number | null; start: Point; before: Point[] }

/**
 * Editing the selected outline (ported from the WSI viewer):
 * - drag inside it to move it, drag a vertex to reshape it;
 * - hovering an edge shows an insertion point, clicking the edge adds a vertex;
 * - Option/Alt-click a vertex deletes it (never below three).
 *
 * Each finished gesture is one undo step; a cancelled one (window blur,
 * selection change) puts the outline back. Dragged vertices stop at the
 * image's border, and so does a moved outline.
 */
export function useShapeEditing(args: {
  enabled: boolean
  /** The open image's size. */
  image: ImageSize | null
  shapes: readonly EditableShape[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onPreview: (id: string, points: Point[]) => void
  onCommit: (id: string, before: Point[]) => void
  onRestore: (id: string, before: Point[]) => void
}) {
  const { enabled, image, shapes, selectedId, onSelect, onPreview, onCommit, onRestore } = args
  const gesture = useRef<Gesture | null>(null)
  const [dragging, setDragging] = useState(false)
  const [hover, setHover] = useState<'body' | 'vertex' | null>(null)
  const [insertion, setInsertion] = useState<InsertionHandle | null>(null)

  const selected = useMemo(
    () => (enabled ? (shapes.find((shape) => shape.id === selectedId) ?? null) : null),
    [enabled, shapes, selectedId],
  )
  const vertices = useMemo<VertexHandle[]>(
    () => selected?.points.map((position, index) => ({ shapeId: selected.id, index, position })) ?? [],
    [selected],
  )

  const finishGesture = useCallback(
    (commit: boolean) => {
      const current = gesture.current
      gesture.current = null
      setDragging(false)
      if (!current) return
      if (commit) onCommit(current.shapeId, current.before)
      else onRestore(current.shapeId, current.before)
    },
    [onCommit, onRestore],
  )

  // Losing the selection or the tool mid-drag cancels rather than commits.
  useEffect(() => {
    if (gesture.current && (!enabled || gesture.current.shapeId !== selected?.id)) finishGesture(false)
    setInsertion((current) => (current && current.shapeId === selected?.id ? current : null))
  }, [enabled, selected?.id, finishGesture])

  // The handles go with their outline (deleted, undone, deselected, another
  // tool), and deck.gl sends no leave event for a layer that is gone: without
  // this the move cursor stays, and with it the block on panning. The next
  // pointer move sets the hover again if a handle is still under it.
  useEffect(() => setHover(null), [enabled, selected?.id])

  useEffect(() => {
    const cancel = () => finishGesture(false)
    window.addEventListener('blur', cancel)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [finishGesture])

  const begin = (shape: EditableShape, vertex: number | null, info: PointerInfo, event: InteractionEvent) => {
    const start = pointOf(info)
    if (!start || isSecondaryButton(event)) return false
    claim(event)
    onSelect(shape.id)
    setInsertion(null)
    gesture.current = { shapeId: shape.id, vertex, start, before: shape.points }
    setDragging(true)
    return true
  }

  const onDrag = (info: PointerInfo, event: InteractionEvent) => {
    const current = gesture.current
    const pointer = pointOf(info)
    if (!current || !pointer) return false
    claim(event)
    const points =
      current.vertex === null
        ? moveShape(current.before, pointer[0] - current.start[0], pointer[1] - current.start[1], image)
        : current.before.map((original, index): Point => (index === current.vertex ? onImage(pointer, image) : original))
    onPreview(current.shapeId, points)
    return true
  }

  const onDragEnd = (info: PointerInfo, event: InteractionEvent) => {
    if (!gesture.current) return false
    onDrag(info, event)
    finishGesture(true)
    setHover(null)
    return true
  }

  /** Applies one discrete edit (insert or delete a vertex) as its own undo step. */
  const replacePoints = (shape: EditableShape, points: Point[]) => {
    onSelect(shape.id)
    onPreview(shape.id, points)
    onCommit(shape.id, shape.points)
  }

  return {
    selected,
    vertices,
    insertion,
    hover,
    dragging,
    body: {
      onHover: (info: PointerInfo) => {
        if (!gesture.current) setHover((current) => (info.object ? 'body' : current === 'body' ? null : current))
      },
      onDragStart: (info: PointerInfo, event: InteractionEvent) => (selected ? begin(selected, null, info, event) : false),
    },
    edge: {
      onHover: (info: PointerInfo) => {
        const point = pointOf(info)
        const edge = info.object && selected && point && !gesture.current ? nearestEdge(point, selected.points) : null
        if (!edge || !selected) {
          setInsertion(null)
          return
        }
        const start = selected.points[edge.insertAt - 1]
        const end = selected.points[edge.insertAt % selected.points.length]
        setInsertion((current) =>
          current?.shapeId === selected.id && current.insertAt === edge.insertAt
            ? current
            : { shapeId: selected.id, insertAt: edge.insertAt, position: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2] },
        )
      },
      onClick: (info: PointerInfo, event: InteractionEvent) => {
        const point = pointOf(info)
        const edge = selected && point && !isSecondaryButton(event) ? nearestEdge(point, selected.points) : null
        if (!edge || !selected) return false
        claim(event)
        setInsertion(null)
        replacePoints(selected, [
          ...selected.points.slice(0, edge.insertAt),
          edge.projected,
          ...selected.points.slice(edge.insertAt),
        ])
        return true
      },
    },
    vertex: {
      onHover: (info: PointerInfo) => {
        if (!gesture.current) setHover((current) => (info.object ? 'vertex' : current === 'vertex' ? null : current))
      },
      onDragStart: (info: PointerInfo<VertexHandle>, event: InteractionEvent) =>
        selected && info.object ? begin(selected, info.object.index, info, event) : false,
      onClick: (info: PointerInfo<VertexHandle>, event: InteractionEvent) => {
        const handle = info.object
        if (!handle || !selected || isSecondaryButton(event)) return false
        // A handle click belongs to the editor even without Alt, so the
        // canvas click underneath doesn't change the selection.
        claim(event)
        if (hasAltKey(event) && selected.points.length > 3) {
          replacePoints(
            selected,
            selected.points.filter((_, index) => index !== handle.index),
          )
        }
        return true
      },
    },
    onDrag,
    onDragEnd,
  }
}

const onImage = (point: Point, image: ImageSize | null): Point => (image ? clampPoint(point, image) : point)

const moveShape = (points: readonly Point[], dx: number, dy: number, image: ImageSize | null): Point[] =>
  image ? translateWithin(points, dx, dy, image) : translate(points, dx, dy)
