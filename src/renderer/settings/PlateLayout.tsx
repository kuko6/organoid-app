import { useEffect, useMemo, useState, type ClipboardEvent, type CSSProperties } from 'react'
import { sampleValue, type SampleField, type Samples } from '../../core/settings/samples'
import { leftOut, type ValueEntry } from './samplesView'

/** What a stroke does: give wells the selected value, leave them out, or take them back in. */
export type PaintMode = 'value' | 'out' | 'in'

/**
 * The plate of the Samples step: one field at a time, wells in their value's
 * colour with its name, left-out wells hatched. A click or a drag across
 * wells paints them with the selected value (or leaves them out); a row
 * letter or column number fills the whole row or column; ⌘V pastes a plate
 * map copied from Excel. Wells without an image can't be clicked, but a
 * row or column fill covers them, so a layout can be made for a whole plate.
 */
export function PlateLayout(props: {
  wells: readonly string[][]
  imageKeys: readonly string[]
  field: SampleField | null
  values: readonly ValueEntry[]
  samples: Samples
  /** What the selected chip paints: a value, or leaving out; null paints nothing. */
  brush: 'value' | 'out' | null
  onPaint: (targets: string[], mode: PaintMode) => void
  onPaste: (text: string) => void
}) {
  const { wells, field, samples } = props
  const [stroke, setStroke] = useState<PaintMode | null>(null)
  const images = useMemo(() => new Set(props.imageKeys), [props.imageKeys])
  const colours = useMemo(() => new Map(props.values.map((entry) => [entry.value, entry.colour])), [props.values])
  const columns = wells[0]?.length ?? 0
  // 384- and 1536-well plates draw small wells, named in their tooltips only.
  const dense = columns > 12

  useEffect(() => {
    if (stroke === null) return
    const end = () => setStroke(null)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [stroke])

  /** The stroke's mode: Leave out takes wells back in when the first one is already out. */
  const modeFor = (targets: readonly string[]): PaintMode | null => {
    if (props.brush === null) return null
    if (props.brush === 'value') return 'value'
    return targets.every((key) => leftOut(samples, key)) ? 'in' : 'out'
  }
  const fill = (targets: string[]) => {
    const mode = modeFor(targets)
    if (mode) props.onPaint(targets, mode)
  }

  const look = (key: string): { className: string; style?: CSSProperties; title: string; label: string } => {
    const value = field ? sampleValue(field, key) : undefined
    const out = leftOut(samples, key)
    if (!images.has(key)) return { className: 'well', title: `${key}: no image`, label: '' }
    if (out) {
      return { className: 'well out', title: `${key}: left out${value === undefined ? '' : ` (${value})`}`, label: value ?? '' }
    }
    if (value === undefined) {
      return { className: 'well', title: `${key}: no ${field?.name ?? 'value'} yet`, label: '' }
    }
    return {
      className: 'well valued',
      style: { background: `var(--value-${colours.get(value) ?? 1})` },
      title: `${key}: ${value}`,
      label: value,
    }
  }

  return (
    <div className="plate-scroll">
      <div
        className={`plate${dense ? ' dense' : ''}`}
        role="group"
        aria-label={`Plate, ${wells.length} rows by ${columns} columns. Paste a plate map with ⌘V.`}
        tabIndex={-1}
        onPaste={(event: ClipboardEvent) => {
          const text = event.clipboardData.getData('text/plain')
          if (!text) return
          event.preventDefault()
          props.onPaste(text)
        }}
      >
        <div className="plate-row heads">
          {wells[0]?.map((_, column) => (
            <button
              key={column}
              type="button"
              className="plate-head"
              title={`Fill column ${column + 1}`}
              onClick={() => fill(wells.map((row) => row[column]))}
            >
              {column + 1}
            </button>
          ))}
        </div>
        {wells.map((row, at) => {
          const letter = row[0]?.replace(/\d+$/, '').toUpperCase() ?? ''
          return (
            <div key={at} className="plate-row">
              <button type="button" className="plate-head" title={`Fill row ${letter}`} onClick={() => fill([...row])}>
                {letter}
              </button>
              {row.map((key) => {
                const { className, style, title, label } = look(key)
                return (
                  <button
                    key={key}
                    type="button"
                    className={className}
                    style={style}
                    title={title}
                    aria-label={title}
                    disabled={!images.has(key)}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return
                      // No text selection or focus ring while painting.
                      event.preventDefault()
                      const mode = modeFor([key])
                      if (!mode) return
                      setStroke(mode)
                      props.onPaint([key], mode)
                    }}
                    onPointerEnter={() => {
                      if (stroke) props.onPaint([key], stroke)
                    }}
                    onClick={(event) => {
                      // A pointer already painted on pointerdown; Enter and Space click with detail 0.
                      if (event.detail === 0) fill([key])
                    }}
                  >
                    {dense ? '' : label}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
