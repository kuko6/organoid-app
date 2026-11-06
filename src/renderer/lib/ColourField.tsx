import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { useRef } from 'react'
import { channelPalette, colourName, type NamedColour } from './channelColours'
import { useDismiss } from './useDismiss'

/**
 * A colour as a dropdown: the current colour's swatch and name, opening the
 * palette by name (the channel colours unless given) and "Custom colour…"
 * (the system picker). The menu's open state belongs to the editor, so Esc
 * closes the menu before the editor.
 */
export function ColourField(props: {
  label: string
  color: string
  onChange: (color: string) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Only the swatch, for a table column of colours (the name is in the tooltip). */
  swatchOnly?: boolean
  palette?: NamedColour[]
  /** The tooltip and menu name; "Colour of <label>" unless given. */
  title?: string
  /** The colour a swatch shows for a choice, when it shows differently from how it is stored. */
  swatch?: (hex: string) => string
  /**
   * A first choice that takes its colour from elsewhere ("Same as accent"),
   * above the palette: `color` is the colour it gives now. While `active`, it
   * names the field.
   */
  follow?: { name: string; color: string; active: boolean; onSelect: () => void }
}) {
  const field = useRef<HTMLSpanElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  useDismiss(props.open, field, () => props.onOpenChange(false))
  const palette = props.palette ?? channelPalette()
  const title = props.title ?? `Colour of ${props.label}`
  const swatch = props.swatch ?? ((hex: string) => hex)
  const following = props.follow?.active ?? false
  const name = following ? props.follow!.name : colourName(props.color, palette)
  const shown = following ? props.follow!.color : props.color

  return (
    <span className="colour-field" ref={field}>
      <button
        type="button"
        className={props.swatchOnly ? 'colour-swatch-button' : 'colour-button'}
        aria-haspopup="menu"
        aria-expanded={props.open}
        title={`${title}${props.swatchOnly ? `: ${name}` : ''}`}
        onClick={() => props.onOpenChange(!props.open)}
      >
        <span className="swatch square" style={{ background: swatch(shown) }} />
        {!props.swatchOnly && (
          <>
            {name}
            <IconChevronDown aria-hidden="true" size={14} stroke={1.8} />
          </>
        )}
      </button>
      {props.open && (
        <div className="colour-menu" role="menu" aria-label={title}>
          {props.follow && (
            <>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={following}
                className="menu-item"
                onClick={() => {
                  props.follow!.onSelect()
                  props.onOpenChange(false)
                }}
              >
                <span className="swatch square" style={{ background: swatch(props.follow.color) }} />
                <span>{props.follow.name}</span>
                <span className="menu-check" aria-hidden="true">
                  {following && <IconCheck size={14} stroke={1.8} />}
                </span>
              </button>
              <div className="menu-separator" role="separator" />
            </>
          )}
          {palette.map((colour) => {
            const checked = !following && colour.hex.toLowerCase() === props.color.toLowerCase()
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
                <span className="swatch square" style={{ background: swatch(colour.hex) }} />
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
        value={shown}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </span>
  )
}
