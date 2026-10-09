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

export type DrawingTool = 'freehand' | 'polygon'

/** Freehand samples closer than this on screen (CSS px) are skipped. */
const MIN_SAMPLE_SCREEN_DISTANCE = 2
/** Keeps the live stroke layer bounded during a very long scribble. */
const MAX_LIVE_STROKE_POINTS = 2048
/** A second polygon click this close in time and space finishes the polygon. */
const DOUBLE_CLICK_MS = 300
const DOUBLE_CLICK_SCREEN_DISTANCE = 6

/**
 * Freehand and polygon drawing. Produces the in-progress outline for display
 * and calls `onFinish` with a cleaned outline when the gesture completes.
 *
 * - Freehand: press and drag; release finishes.
 * - Polygon: click to place points; double-click, Enter or clicking the first
 *   point finishes; Backspace removes the last point; Esc cancels.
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
  const stroking = useRef(false)
  const lastScreen = useRef<Point | null>(null)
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
    stroking.current = false
    lastScreen.current = null
    lastClick.current = null
    publishNow()
    setHoverPoint(null)
    return hadOutline
  }, [publishNow])

  useEffect(() => {
    reset()
  }, [tool, resetKey, reset])

  // An interrupted freehand drag (window switch, cancelled pointer) is
  // discarded rather than committed half-drawn. A polygon in progress
  // survives: its points were placed deliberately.
  useEffect(() => {
    const interrupt = () => {
      if (stroking.current) reset()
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
  }, [reset])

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

  // --- freehand ---------------------------------------------------------------

  const appendStrokePoint = (info: PointerInfo, event: InteractionEvent, force: boolean) => {
    const point = pointOf(info)
    if (!point) return
    const screen = screenPointOf(info, event)
    if (!force && screen && lastScreen.current && distance(screen, lastScreen.current) < MIN_SAMPLE_SCREEN_DISTANCE) {
      return
    }
    if (points.current.length >= MAX_LIVE_STROKE_POINTS) {
      // Halve in place: keeps the whole stroke's shape; the committed outline
      // is simplified much further anyway.
      points.current = points.current.filter((_, index) => index % 2 === 0)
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
    points.current = [point]
    lastScreen.current = screenPointOf(info, event)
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
    finish('freehand')
  }

  // --- polygon ----------------------------------------------------------------

  const onClick = (info: PointerInfo, event: InteractionEvent) => {
    if (tool !== 'polygon' || panning || isSecondaryButton(event)) return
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
      finish('polygon')
      return
    }
    lastClick.current = screen ? { time: now, screen } : null
    points.current = [...points.current, point]
    publishNow()
  }

  const onHover = (info: PointerInfo) => {
    setHoverPoint(tool === 'polygon' && !panning && points.current.length > 0 ? pointOf(info) : null)
  }

  /** Clicking the first point of a polygon with three or more points closes it. */
  const onPolygonVertexClick = (info: PointerInfo<{ index: number }>, event: InteractionEvent): boolean => {
    if (tool !== 'polygon' || panning || info.object?.index !== 0 || points.current.length < 3) return false
    claim(event)
    return finish('polygon')
  }

  return {
    /** The outline being drawn (freehand stroke or placed polygon points). */
    livePoints,
    /** Where the next polygon edge would go. */
    hoverPoint,
    /** A stroke or polygon is in progress. */
    isActive: () => stroking.current || points.current.length > 0,
    handlers: { onDragStart, onDrag, onDragEnd, onClick, onHover },
    onPolygonVertexClick,
    finishPolygon: () => tool === 'polygon' && points.current.length >= 3 && finish('polygon'),
    /** Removes the last polygon point; false when there is none. */
    removeLastPoint: () => {
      if (tool !== 'polygon' || points.current.length === 0) return false
      points.current = points.current.slice(0, -1)
      lastClick.current = null
      publishNow()
      return true
    },
    /** Drops the outline in progress; false when there is none. */
    cancel: reset,
  }
}
