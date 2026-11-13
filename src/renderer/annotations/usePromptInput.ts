import { useCallback, useEffect, useRef, useState } from 'react'
import type { Point } from '../../core/annotations/types'
import { NO_PROMPTS, type Prompts } from '../../core/segmentation/prompts'
import { isTyping } from '../lib/commands'
import { claim, hasAltKey, isSecondaryButton, pointOf, type InteractionEvent, type PointerInfo } from '../viewer/overlay'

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
 * Every change keeps the previous prompts, so Backspace steps back one
 * change at a time. Changing `resetKey` (the image) clears everything.
 */
export function usePromptInput(args: {
  active: boolean
  resetKey: unknown
  /** Called before the first prompt of a new set is added. */
  onStart: () => void
}) {
  const { active, resetKey, onStart } = args
  const [prompts, setPrompts] = useState<Prompts>(NO_PROMPTS)
  const history = useRef<Prompts[]>([])
  const latest = useRef(prompts)
  latest.current = prompts
  const [liveBox, setLiveBox] = useState<Box | null>(null)
  const boxStart = useRef<Point | null>(null)
  const shiftHeld = useShiftHeld(active)
  /** The point under the pointer, and the one being dragged (with the prompts before the drag). */
  const [hovered, setHovered] = useState<number | null>(null)
  const moving = useRef<{ index: number; before: Prompts } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [edits, setEdits] = useState(0)

  const clear = useCallback(() => {
    const had = latest.current !== NO_PROMPTS
    history.current = []
    boxStart.current = null
    moving.current = null
    setLiveBox(null)
    setHovered(null)
    setDragging(false)
    setPrompts(NO_PROMPTS)
    return had
  }, [])

  useEffect(() => {
    clear()
  }, [resetKey, clear])

  /** `before` lets a drag record the state from before its live updates. */
  const change = (next: Prompts, before: Prompts = latest.current) => {
    if (before === NO_PROMPTS) onStart()
    history.current = [...history.current, before]
    latest.current = next
    setPrompts(next)
  }

  /** Replaces point `index` (or removes it, with null) without recording history. */
  const withPoint = (prompts: Prompts, index: number, point: Prompts['points'][number] | null): Prompts => ({
    ...prompts,
    points: point
      ? prompts.points.map((existing, at) => (at === index ? point : existing))
      : prompts.points.filter((_, at) => at !== index),
  })

  const edited = (next: Prompts, before?: Prompts) => {
    change(next, before)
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
      const point = latest.current.points[index]
      if (hasAltKey(event)) {
        setHovered(null)
        edited(withPoint(latest.current, index, null))
      } else {
        edited(withPoint(latest.current, index, { ...point, positive: !point.positive }))
      }
      return true
    },
    onDragStart: (info: PointerInfo<{ index: number }>, event: InteractionEvent): boolean => {
      const index = info.object?.index
      if (!active || index === undefined || isSecondaryButton(event)) return false
      claim(event)
      moving.current = { index, before: latest.current }
      setDragging(true)
      return true
    },
    onDrag: (info: PointerInfo, event: InteractionEvent): boolean => {
      const move = moving.current
      const point = pointOf(info)
      if (!move || !point) return false
      claim(event)
      const current = latest.current.points[move.index]
      latest.current = withPoint(latest.current, move.index, { ...current, x: point[0], y: point[1] })
      setPrompts(latest.current)
      return true
    },
    onDragEnd: (info: PointerInfo, event: InteractionEvent): boolean => {
      const move = moving.current
      if (!move) return false
      pointHandlers.onDrag(info, event)
      moving.current = null
      setDragging(false)
      // One history step for the whole drag, recorded against the pre-drag points.
      edited(latest.current, move.before)
      return true
    },
  }

  const addPoint = (point: Point, positive: boolean) =>
    change({ ...latest.current, points: [...latest.current.points, { x: point[0], y: point[1], positive }] })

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
    change({ ...latest.current, box: [start[0], start[1], end[0], end[1]] })
  }

  // Backspace can remove the point under the pointer, and deck.gl sends no
  // leave event for a point (or a whole layer) that is gone.
  const hoveredPoint = active && hovered !== null && hovered < prompts.points.length ? hovered : null

  return {
    prompts,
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
    /** Backspace: removes the last prompt; false when there is none. */
    removeLast(): boolean {
      const previous = history.current.at(-1)
      if (!previous) return false
      history.current = history.current.slice(0, -1)
      latest.current = previous
      setPrompts(previous)
      return true
    },
    /** Esc: clears all prompts; false when there were none. */
    clear,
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
