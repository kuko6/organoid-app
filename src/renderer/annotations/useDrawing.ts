import { useCallback, useEffect, useRef, useState } from 'react'
import { clipToImage, distance, prepareFreehand, preparePolygon, type ImageSize } from '../../core/annotations/geometry'
import type { Point } from '../../core/annotations/types'
import {
  claim,
  isSecondaryButton,
  pointOf,
  screenPointOf,
  type InteractionEvent,
  type PointerInfo,
} from '../viewer/overlay'
import { closesOutline, screenScale, thinStrokes, withoutLastStroke } from './freehandStrokes'

export type DrawingTool = 'freehand' | 'polygon'

/** Freehand samples closer than this on screen (CSS px) are skipped. */
const MIN_SAMPLE_SCREEN_DISTANCE = 2
/** Keeps the live stroke layer bounded during a very long scribble. */
const MAX_LIVE_STROKE_POINTS = 2048
/** A second click this close in time and space finishes the outline. */
const DOUBLE_CLICK_MS = 300
const DOUBLE_CLICK_SCREEN_DISTANCE = 6

/**
 * Freehand and polygon drawing. Produces the in-progress outline for display
 * and calls `onFinish` with a cleaned outline when it is closed.
 *
 * - Freehand: press and drag. Letting go where the outline started closes
 *   it; letting go elsewhere pauses it, and the next drag (or click) draws
 *   on from its end, joined by a straight line (`freehandStrokes.ts`).
 * - Polygon: click to place points.
 *
 * Both finish with a double-click, Enter or a click on the first point;
 * Backspace takes back the last polygon point or freehand stroke; Esc
 * cancels. Between gestures Space pans, so an outline can be drawn over
 * more than one screen.
 *
 * Changing the tool or `resetKey` (the image) cancels an unfinished outline.
 * Strokes and points may go off the image; the finished outline is clipped
 * to it.
 */
export function useDrawing(args: {
  tool: DrawingTool | null
  /** Space is held: pointer input belongs to panning. */
  panning: boolean
  resetKey: unknown
  /** The open image's size. */
  image: ImageSize | null
  onFinish: (points: Point[], tool: DrawingTool) => void
}) {
  const { tool, panning, resetKey, image, onFinish } = args
  // The authoritative outline lives in a ref: pointer events arrive faster
  // than React should re-render, so the visible copy is published at most
  // once per animation frame.
  const points = useRef<Point[]>([])
  /** Freehand: where each stroke (or click) begins in `points`. */
  const strokeStarts = useRef<number[]>([])
  const stroking = useRef(false)
  /** The stroke under way has moved on screen: one that hasn't was a click. */
  const strokeMoved = useRef(false)
  const lastScreen = useRef<Point | null>(null)
  /** Freehand: CSS px per image px, measured during the current stroke. */
  const scale = useRef<number | null>(null)
  const lastClick = useRef<{ time: number; screen: Point } | null>(null)
  const frame = useRef<number | null>(null)
  const [livePoints, setLivePoints] = useState<Point[]>([])
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null)

  const publishNow = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    setLivePoints([...points.current])
  }, [])

  const publishSoon = useCallback(() => {
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      setLivePoints([...points.current])
    })
  }, [])

  const reset = useCallback(() => {
    const hadOutline = points.current.length > 0
    points.current = []
    strokeStarts.current = []
    stroking.current = false
    lastScreen.current = null
    scale.current = null
    lastClick.current = null
    publishNow()
    setHoverPoint(null)
    return hadOutline
  }, [publishNow])

  useEffect(() => {
    reset()
  }, [tool, resetKey, reset])

  /**
   * Ends the freehand stroke under way. Its points stay as a paused outline,
   * except a first stroke that never moved: that was a click, not an outline.
   */
  const endStroke = useCallback(() => {
    stroking.current = false
    if (strokeStarts.current.length === 1 && !strokeMoved.current) {
      reset()
      return
    }
    publishNow()
  }, [publishNow, reset])

  // An interrupted freehand drag (window switch, cancelled pointer) pauses
  // the outline as if the pointer had been let go there; it never closes it.
  useEffect(() => {
    const interrupt = () => {
      if (stroking.current) endStroke()
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') interrupt()
    }
    window.addEventListener('blur', interrupt)
    window.addEventListener('pointercancel', interrupt)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', interrupt)
      window.removeEventListener('pointercancel', interrupt)
      document.removeEventListener('visibilitychange', onVisibility)
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [endStroke])

  const finish = useCallback(
    (finishedTool: DrawingTool) => {
      const drawn = image ? clipToImage(points.current, image) : points.current
      const outline = finishedTool === 'freehand' ? prepareFreehand(drawn) : preparePolygon(drawn)
      reset()
      if (outline) onFinish(outline, finishedTool)
      return outline !== null
    },
    [image, onFinish, reset],
  )

  /** Enter, a double-click or the first point: closes an outline of three or more points. */
  const canFinish = () => tool !== null && !stroking.current && points.current.length >= 3

  // --- freehand ---------------------------------------------------------------

  const appendStrokePoint = (info: PointerInfo, event: InteractionEvent, force: boolean) => {
    const point = pointOf(info)
    if (!point) return
    const screen = screenPointOf(info, event)
    const previous = points.current[points.current.length - 1]
    if (screen && lastScreen.current) {
      const moved = distance(screen, lastScreen.current) >= MIN_SAMPLE_SCREEN_DISTANCE
      if (!force && !moved) return
      if (moved) strokeMoved.current = true
      scale.current =
        screenScale([previous, point], [lastScreen.current, screen], MIN_SAMPLE_SCREEN_DISTANCE) ?? scale.current
    }
    if (points.current.length >= MAX_LIVE_STROKE_POINTS) {
      // Halve in place: keeps the whole outline's shape and where strokes
      // join; the committed outline is simplified much further anyway.
      const thinned = thinStrokes(points.current, strokeStarts.current)
      points.current = thinned.points
      strokeStarts.current = thinned.starts
    }
    points.current.push(point)
    lastScreen.current = screen
    publishSoon()
  }

  const onDragStart = (info: PointerInfo, event: InteractionEvent) => {
    if (tool !== 'freehand' || panning || isSecondaryButton(event)) return
    const point = pointOf(info)
    if (!point) return
    claim(event)
    stroking.current = true
    strokeMoved.current = false
    strokeStarts.current.push(points.current.length)
    points.current.push(point)
    lastScreen.current = screenPointOf(info, event)
    // The zoom may have changed while paused: measure it afresh.
    scale.current = null
    lastClick.current = null
    publishSoon()
  }

  const onDrag = (info: PointerInfo, event: InteractionEvent) => {
    if (!stroking.current) return
    claim(event)
    appendStrokePoint(info, event, false)
  }

  const onDragEnd = (info: PointerInfo, event: InteractionEvent) => {
    if (!stroking.current) return
    claim(event)
    appendStrokePoint(info, event, true)
    if (closesOutline(points.current, scale.current)) {
      stroking.current = false
      finish('freehand')
    } else {
      endStroke()
    }
  }

  // --- clicks (polygon points, freehand straight stretches) ---------------------

  const onClick = (info: PointerInfo, event: InteractionEvent) => {
    if (tool === null || panning || isSecondaryButton(event) || stroking.current) return
    // A freehand click only extends a paused outline: on its own it isn't one.
    if (tool === 'freehand' && points.current.length === 0) return
    const point = pointOf(info)
    if (!point) return
    claim(event)
    const screen = screenPointOf(info, event)
    const previous = lastClick.current
    const now = performance.now()
    if (
      previous &&
      screen &&
      now - previous.time < DOUBLE_CLICK_MS &&
      distance(screen, previous.screen) < DOUBLE_CLICK_SCREEN_DISTANCE
    ) {
      // The first click of the double-click already placed this point.
      if (canFinish()) finish(tool)
      return
    }
    lastClick.current = screen ? { time: now, screen } : null
    if (tool === 'freehand') strokeStarts.current.push(points.current.length)
    points.current = [...points.current, point]
    lastScreen.current = screen
    publishNow()
  }

  const onHover = (info: PointerInfo) => {
    setHoverPoint(tool === 'polygon' && !panning && points.current.length > 0 ? pointOf(info) : null)
  }

  /** Clicking the first point of an outline with three or more points closes it. */
  const onStartPointClick = (info: PointerInfo<{ index: number }>, event: InteractionEvent): boolean => {
    if (panning || info.object?.index !== 0 || !canFinish()) return false
    claim(event)
    return finish(tool!)
  }

  return {
    /** The outline being drawn (freehand strokes or placed polygon points). */
    livePoints,
    /** Where the next polygon edge would go. */
    hoverPoint,
    /** A freehand stroke is under way (the pointer is down). */
    isStroking: () => stroking.current,
    handlers: { onDragStart, onDrag, onDragEnd, onClick, onHover },
    onStartPointClick,
    /** Enter: closes the outline being drawn. */
    finishOutline: () => canFinish() && finish(tool!),
    /** Removes the last polygon point or freehand stroke; false when there is none. */
    removeLast: () => {
      if (tool === null || stroking.current || points.current.length === 0) return false
      if (tool === 'freehand') {
        const rest = withoutLastStroke(points.current, strokeStarts.current)
        points.current = rest.points
        strokeStarts.current = rest.starts
      } else {
        points.current = points.current.slice(0, -1)
      }
      lastClick.current = null
      publishNow()
      return true
    },
    /** Drops the outline in progress; false when there is none. */
    cancel: reset,
  }
}
