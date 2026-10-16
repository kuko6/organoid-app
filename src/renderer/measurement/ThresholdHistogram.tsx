import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { MeasurementDomain } from '../../core/measurement/conversion'
import {
  binCounts,
  countAtOrAbove,
  histogramBins,
  histogramPath,
  PLOT_BINS,
  positionValue,
  valuePosition,
  type ValueCounts,
} from './valueHistogram'
import { AUTO_METHODS, suggestCutoff, type AutoMethod } from './autoThreshold'

/** Drawing units: the SVG stretches to the panel, one unit per bin across. */
const HEIGHT = 100
/** Room above the peaks, so lines along the top aren't cut by the box. */
const HEADROOM = 8

export type HistogramValues = {
  image: ValueCounts
  /**
   * The selected object's pixels (numbered as in the table), or with `number`
   * null every object's together; null without objects.
   */
  objects: { number: number | null; values: ValueCounts } | null
}

/**
 * One channel's histogram with its cutoff: the whole image filled grey, the
 * objects as a line in the channel colour (the selected one, else all of
 * them; each series scaled to its own peak), and the counted values (at or
 * above the cutoff) in the highlight colour. Click or drag to set the cutoff;
 * arrow keys step it (Shift: ten steps), or pick an automatic suggestion
 * (marked while previewed). Below it, each series' share of
 * pixels the cutoff counts. One objects line, not two: overlaid lines of
 * similar shape can't be told apart.
 */
export function ThresholdHistogram(props: {
  label: string
  values: HistogramValues
  domain: MeasurementDomain
  cutoff: number | undefined
  color: string
  highlight: string
  log: boolean
  onChange: (value: number) => void
}) {
  const { values, domain, cutoff, log } = props
  const clipId = useId()
  const bins = useMemo(() => histogramBins(domain, PLOT_BINS), [domain])
  const path = (series: ValueCounts | undefined, shape: 'area' | 'line') =>
    series ? histogramPath(binCounts(series, bins), HEIGHT, log, shape) : ''
  const imagePath = useMemo(() => path(values.image, 'area'), [values.image, bins, log])
  const objectsPath = useMemo(() => path(values.objects?.values, 'line'), [values.objects, bins, log])
  const x = cutoff === undefined ? null : valuePosition(cutoff, bins) * bins.count
  // Suggestions from the whole image, as ImageJ's Auto Threshold uses the image's histogram.
  const suggestions = useMemo(
    () =>
      AUTO_METHODS.flatMap((auto) => {
        const value = suggestCutoff(values.image, domain, auto.method)
        return value === null ? [] : [{ ...auto, value }]
      }),
    [values.image, domain],
  )
  /**
   * The suggestion being previewed (its button hovered or focused), not yet
   * applied: marked on the histogram and explained below the buttons.
   */
  const [previewedMethod, setPreviewed] = useState<AutoMethod | null>(null)
  const previewed = suggestions.find((suggestion) => suggestion.method === previewedMethod) ?? null
  const previewedX = previewed === null ? null : valuePosition(previewed.value, bins) * bins.count
  const tipId = useId()

  const set = (value: number) => {
    if (value !== cutoff) props.onChange(value)
  }
  const setAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    set(positionValue((event.clientX - box.left) / box.width, bins, domain))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = (domain.integer ? 1 : bins.width) * (event.shiftKey ? 10 : 1)
    const from = cutoff ?? domain.min
    const next = {
      ArrowLeft: from - step,
      ArrowDown: from - step,
      ArrowRight: from + step,
      ArrowUp: from + step,
      Home: domain.min,
      End: domain.max,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    set(positionValue(valuePosition(next, bins), bins, domain))
  }

  return (
    <div className="threshold-histogram">
      <div
        className="threshold-plot"
        role="slider"
        tabIndex={0}
        aria-label={`${props.label} threshold`}
        aria-valuemin={domain.min}
        aria-valuemax={domain.max}
        aria-valuenow={cutoff}
        aria-valuetext={cutoff === undefined ? 'none' : String(cutoff)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          setAt(event)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) setAt(event)
        }}
        onKeyDown={onKeyDown}
      >
        <svg viewBox={`0 ${-HEADROOM} ${bins.count} ${HEIGHT + HEADROOM}`} preserveAspectRatio="none" aria-hidden="true">
          <clipPath id={clipId}>
            <rect x={x ?? bins.count} y={-HEADROOM} width={bins.count} height={HEIGHT + HEADROOM} />
          </clipPath>
          <path d={imagePath} className="image-values" />
          <path d={imagePath} className="counted-values" fill={props.highlight} clipPath={`url(#${clipId})`} />
          {objectsPath && <path d={objectsPath} className="object-values" stroke={props.color} />}
          {previewedX !== null && <line x1={previewedX} x2={previewedX} y1={-HEADROOM} y2={HEIGHT} className="suggested" />}
          {x !== null && <line x1={x} x2={x} y1={-HEADROOM} y2={HEIGHT} stroke={props.highlight} className="cutoff" />}
        </svg>
      </div>
      <div className="row muted threshold-axis">
        <span>{domain.min}</span>
        <span className="spacer" />
        <span>{domain.max}</span>
      </div>
      {suggestions.length > 0 && (
        <div className="threshold-auto">
          <div className="row">
            <span className="muted">Auto</span>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.method}
                type="button"
                className={`chip${suggestion.value === cutoff ? ' selected' : ''}`}
                aria-describedby={previewedMethod === suggestion.method ? tipId : undefined}
                onPointerEnter={() => setPreviewed(suggestion.method)}
                onPointerLeave={() => setPreviewed(null)}
                onFocus={() => setPreviewed(suggestion.method)}
                onBlur={() => setPreviewed(null)}
                onClick={() => set(suggestion.value)}
              >
                {suggestion.name} <strong>{suggestion.value}</strong>
              </button>
            ))}
          </div>
          {previewed && (
            <div id={tipId} role="tooltip" className="auto-tip">
              <strong>{previewed.name}</strong>: {previewed.when}
            </div>
          )}
        </div>
      )}
      {cutoff === undefined ? (
        <p className="error">No threshold yet: click the histogram. Until then this channel scores with 0.</p>
      ) : (
        <p className="muted threshold-share">
          At or above <strong>{cutoff}</strong>: <strong>{share(countAtOrAbove(values.image, cutoff))}</strong> of the image
          {values.objects && (
            <>
              , <strong>{share(countAtOrAbove(values.objects.values, cutoff))}</strong> of{' '}
              {values.objects.number === null ? 'the object pixels' : `object ${values.objects.number}'s pixels`}
            </>
          )}
        </p>
      )}
      {values.objects?.number === null && (
        <p className="muted">Select an object (on the image or in the table) to see only its values.</p>
      )}
    </div>
  )
}

function share({ above, total }: { above: number; total: number }): string {
  return total === 0 ? '0%' : `${((above / total) * 100).toFixed(1)}%`
}
