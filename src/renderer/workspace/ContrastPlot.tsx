import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { PixelArray } from '../../core/images/types'
import { binCounts, histogramPath, positionValue, planeValues, valuePosition } from '../measurement/valueHistogram'
import { arrowStep, contrastAxis, moveEdge, windowStep } from './contrastWindow'

/** Drawing units: the SVG stretches to the editor, one unit per bin across. */
const HEIGHT = 64

type Edge = 'low' | 'high'

/**
 * A channel's pixel values on this image, in its colour and dimmed outside
 * the display window; the window's two edges are handles to drag (or move
 * with the arrow keys, Shift for ten steps). Counts are linear, or on a log
 * scale on request so faint signal shows next to the background's peak.
 */
export function ContrastPlot(props: {
  label: string
  plane: { data: PixelArray; range: [number, number] }
  contrast: [number, number]
  color: string
  log: boolean
  onChange: (contrast: [number, number]) => void
}) {
  const { plane, contrast, log } = props
  const axis = useMemo(() => contrastAxis(plane), [plane])
  const counts = useMemo(() => binCounts(planeValues(plane, 'raw'), axis.bins), [plane, axis])
  const area = useMemo(
    () => ({ fill: histogramPath(counts, HEIGHT, log, 'area'), top: histogramPath(counts, HEIGHT, log, 'line') }),
    [counts, log],
  )
  const plot = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<Edge | null>(null)

  const { count } = axis.bins
  const at = (value: number) => valuePosition(value, axis.bins)
  const move = (edge: Edge, value: number) => props.onChange(moveEdge(contrast, edge, value, windowStep(axis)))
  const valueUnder = (clientX: number) => {
    const box = plot.current!.getBoundingClientRect()
    return positionValue((clientX - box.left) / box.width, axis.bins, axis.domain)
  }

  const handle = (edge: Edge, value: number) => (
    <div
      className="contrast-handle"
      role="slider"
      tabIndex={0}
      aria-label={`${edge === 'low' ? 'Low' : 'High'} end of the ${props.label} window`}
      aria-valuemin={axis.domain.min}
      aria-valuemax={axis.domain.max}
      aria-valuenow={value}
      style={{ left: `${at(value) * 100}%` }}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(edge)
      }}
      onPointerMove={(event) => {
        if (dragging === edge) move(edge, valueUnder(event.clientX))
      }}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
      onKeyDown={(event: KeyboardEvent) => {
        const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
        if (direction === undefined) return
        event.preventDefault()
        move(edge, value + direction * arrowStep(axis, event.shiftKey))
      }}
    />
  )

  return (
    <div className="contrast-plot" ref={plot} style={{ color: props.color }}>
      <svg viewBox={`0 0 ${count} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="contrast-area" d={area.fill} />
        <path className="contrast-line" d={area.top} />
        <rect className="contrast-dim" x={0} y={0} width={at(contrast[0]) * count} height={HEIGHT} />
        <rect className="contrast-dim" x={at(contrast[1]) * count} y={0} width={count} height={HEIGHT} />
      </svg>
      {handle('low', contrast[0])}
      {handle('high', contrast[1])}
    </div>
  )
}
