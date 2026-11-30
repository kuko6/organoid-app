import { useEffect, useRef, useState } from 'react'
import type { Point } from '../../core/annotations/types'
import { NO_PROMPTS, hasPrompts, type Prompts } from '../../core/segmentation/prompts'
import { isTyping } from '../lib/commands'
import { claim, hasAltKey, isSecondaryButton, pointOf, type InteractionEvent, type PointerInfo } from '../viewer/overlay'
import type { AnnotationDocument } from './annotationDocument'

type Box = [number, number, number, number]

/** Drags shorter than this (image px) are treated as clicks, not boxes. */
const MIN_BOX_SIDE = 2

/**
 * The Click tool's input. Click adds a point inside the object; Shift-click
 * or right-click adds one outside; Shift-drag draws the box (one per object;
 * a new one replaces it). Left-drag still pans: prompts are clicks.
 *
 * Existing points can be edited: drag one to move it, Option-click to delete
 * it, click it to flip it between inside and outside. Each edit bumps
 * `edits`, so an outline made from the old points can be redone.
 *
 * The prompts live in the image's document, where each change is one undo
 * step (a drag is one step); this hook only turns pointer input into those
 * changes. Changing `resetKey` (the image) drops a gesture in progress.
 */
export function usePromptInput(args: {
  active: boolean
  resetKey: unknown
  /** The open image's document, which owns the prompts. */
  document: AnnotationDocument | null
  /** Its prompts, for what is drawn; handlers read the document itself. */
  prompts: Prompts
  /** Called before the first prompt of a new set is added. */
  onStart: () => void
}) {
  const { active, resetKey, document, prompts, onStart } = args
  /** The prompts right now: several events can arrive before the next render. */
  const current = () => document?.getSnapshot().prompts ?? NO_PROMPTS
  const [liveBox, setLiveBox] = useState<Box | null>(null)
  const boxStart = useRef<Point | null>(null)
  const shiftHeld = useShiftHeld(active)
  /** The point under the pointer, and the one being dragged (with the prompts before the drag). */
  const [hovered, setHovered] = useState<number | null>(null)
  const moving = useRef<{ index: number; before: Prompts } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [edits, setEdits] = useState(0)

  useEffect(() => {
    boxStart.current = null
    moving.current = null
    setLiveBox(null)
    setHovered(null)
    setDragging(false)
  }, [resetKey])

  const change = (next: Prompts) => {
    if (!document) return
    if (!hasPrompts(current())) onStart()
    document.setPrompts(next)
  }

  /** Replaces point `index` (or removes it, with null) without recording history. */
  const withPoint = (prompts: Prompts, index: number, point: Prompts['points'][number] | null): Prompts => ({
    ...prompts,
    points: point
      ? prompts.points.map((existing, at) => (at === index ? point : existing))
      : prompts.points.filter((_, at) => at !== index),
  })

  const edited = (next: Prompts) => {
    change(next)
    setEdits((count) => count + 1)
  }

  // Handlers for the prompt-point layer. They return true when they took the
  // event, so the canvas-level click doesn't also add a point.
  const pointHandlers = {
    onHover: (info: PointerInfo<{ index: number }>) => {
      if (!moving.current) setHovered(active && info.object ? info.object.index : null)
    },
    onClick: (info: PointerInfo<{ index: number }>, event: InteractionEvent): boolean => {
      const index = info.object?.index
      if (!active || index === undefined || isSecondaryButton(event)) return false
      claim(event)
      const point = current().points[index]
      if (hasAltKey(event)) {
        setHovered(null)
        edited(withPoint(current(), index, null))
      } else {
        edited(withPoint(current(), index, { ...point, positive: !point.positive }))
      }
      return true
    },
    onDragStart: (info: PointerInfo<{ index: number }>, event: InteractionEvent): boolean => {
      const index = info.object?.index
      if (!active || index === undefined || isSecondaryButton(event)) return false
      claim(event)
      moving.current = { index, before: current() }
      setDragging(true)
      return true
    },
    onDrag: (info: PointerInfo, event: InteractionEvent): boolean => {
      const move = moving.current
      const point = pointOf(info)
      if (!move || !point) return false
      claim(event)
      const moved = current().points[move.index]
      document?.previewPrompts(withPoint(current(), move.index, { ...moved, x: point[0], y: point[1] }))
      return true
    },
    onDragEnd: (info: PointerInfo, event: InteractionEvent): boolean => {
      const move = moving.current
      if (!move) return false
      pointHandlers.onDrag(info, event)
      moving.current = null
      setDragging(false)
      // One undo step for the whole drag, recorded against the pre-drag points.
      document?.commitPrompts(move.before)
      setEdits((count) => count + 1)
      return true
    },
  }

  const addPoint = (point: Point, positive: boolean) =>
    change({ ...current(), points: [...current().points, { x: point[0], y: point[1], positive }] })

  const onClick = (info: PointerInfo, event: InteractionEvent) => {
    // Right-clicks arrive through onContextMenu instead.
    if (!active || isSecondaryButton(event)) return
    const point = pointOf(info)
    if (!point) return
    claim(event)
    addPoint(point, !(event.srcEvent as MouseEvent | undefined)?.shiftKey)
  }

  const onContextMenu = (point: Point) => {
    if (active) addPoint(point, false)
  }

  const onDragStart = (info: PointerInfo, event: InteractionEvent) => {
    if (!active || !shiftHeld) return
    const point = pointOf(info)
    if (!point) return
    claim(event)
    boxStart.current = point
    setLiveBox([point[0], point[1], point[0], point[1]])
  }

  const onDrag = (info: PointerInfo, event: InteractionEvent) => {
    const start = boxStart.current
    const point = pointOf(info)
    if (!start || !point) return
    claim(event)
    setLiveBox([start[0], start[1], point[0], point[1]])
  }

  const onDragEnd = (info: PointerInfo, event: InteractionEvent) => {
    const start = boxStart.current
    if (!start) return
    claim(event)
    boxStart.current = null
    setLiveBox(null)
    const end = pointOf(info) ?? start
    if (Math.abs(end[0] - start[0]) < MIN_BOX_SIDE || Math.abs(end[1] - start[1]) < MIN_BOX_SIDE) {
      // Too small to be a box: deck already classed it as a drag, so no
      // click follows. Treat it as the Shift-click it nearly was.
      addPoint(start, false)
      return
    }
    change({ ...current(), box: [start[0], start[1], end[0], end[1]] })
  }

  // Backspace can remove the point under the pointer, and deck.gl sends no
  // leave event for a point (or a whole layer) that is gone.
  const hoveredPoint = active && hovered !== null && hovered < prompts.points.length ? hovered : null

  return {
    /** The box being dragged, before it becomes a prompt. */
    liveBox,
    /** Shift is held with the tool active: left-drag draws a box instead of panning. */
    boxMode: active && shiftHeld,
    /** The prompt point under the pointer or being dragged ("hover"/"drag"), for cursors and panning. */
    pointState: dragging ? ('drag' as const) : hoveredPoint !== null ? ('hover' as const) : null,
    hoveredPoint,
    /** Counts edits to existing points (moves, deletes, flips). */
    edits,
    handlers: { onClick, onContextMenu, onDragStart, onDrag, onDragEnd },
    pointHandlers,
  }
}

/** Whether Shift is held while `enabled`, outside text fields. */
function useShiftHeld(enabled: boolean): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!enabled) {
      setHeld(false)
      return
    }
    const update = (event: KeyboardEvent) => {
      if (!isTyping(event.target)) setHeld(event.shiftKey)
    }
    const release = () => setHeld(false)
    window.addEventListener('keydown', update)
    window.addEventListener('keyup', update)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', update)
      window.removeEventListener('keyup', update)
      window.removeEventListener('blur', release)
    }
  }, [enabled])
  return held
}
