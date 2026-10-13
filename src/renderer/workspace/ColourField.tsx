import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { useRef } from 'react'
import { channelPalette, colourName } from '../lib/channelColours'
import { useDismiss } from '../lib/useDismiss'

/**
 * A channel's colour as a dropdown: the current colour's swatch and name,
 * opening the channel colours by name and "Custom colour…" (the system
 * picker). The menu's open state belongs to the editor, so Esc closes the
 * menu before the editor.
 */
export function ColourField(props: {
  label: string
  color: string
  onChange: (color: string) => void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const field = useRef<HTMLSpanElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  useDismiss(props.open, field, () => props.onOpenChange(false))
  const palette = channelPalette()

  return (
    <span className="colour-field" ref={field}>
      <button
        type="button"
        className="colour-button"
        aria-haspopup="menu"
        aria-expanded={props.open}
        title={`Colour of ${props.label}`}
        onClick={() => props.onOpenChange(!props.open)}
      >
        <span className="swatch square" style={{ background: props.color }} />
        {colourName(props.color, palette)}
        <IconChevronDown aria-hidden="true" size={14} stroke={1.8} />
      </button>
      {props.open && (
        <div className="colour-menu" role="menu" aria-label={`Colour of ${props.label}`}>
          {palette.map((colour) => {
            const checked = colour.hex.toLowerCase() === props.color.toLowerCase()
            return (
              <button
                key={colour.name}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                className="menu-item"
                onClick={() => {
                  props.onChange(colour.hex)
                  props.onOpenChange(false)
                }}
              >
                <span className="swatch square" style={{ background: colour.hex }} />
                <span>{colour.name}</span>
                <span className="menu-check" aria-hidden="true">
                  {checked && <IconCheck size={14} stroke={1.8} />}
                </span>
              </button>
            )
          })}
          <div className="menu-separator" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              props.onOpenChange(false)
              picker.current?.showPicker()
            }}
          >
            <span>Custom colour…</span>
          </button>
        </div>
      )}
      {/* The system colour picker, opened by "Custom colour…". */}
      <input
        ref={picker}
        type="color"
        className="colour-picker"
        tabIndex={-1}
        aria-hidden="true"
        value={props.color}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </span>
  )
}
