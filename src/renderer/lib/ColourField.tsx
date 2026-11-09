import { IconChevronDown } from '@tabler/icons-react'
import { useRef } from 'react'
import { channelPalette, colourName, type NamedColour } from './channelColours'
import { Menu, type MenuItem } from './Menu'
import { useMenuButton } from './useMenuButton'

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
  const { group, button, close, buttonProps } = useMenuButton<HTMLSpanElement>(props.open, props.onOpenChange)
  const picker = useRef<HTMLInputElement>(null)
  const palette = props.palette ?? channelPalette()
  const title = props.title ?? `Colour of ${props.label}`
  const swatch = (hex: string) => <span className="swatch square" style={{ background: props.swatch?.(hex) ?? hex }} />
  const following = props.follow?.active ?? false
  const name = following ? props.follow!.name : colourName(props.color, palette)
  const shown = following ? props.follow!.color : props.color

  const choose = (apply: () => void) => () => {
    close()
    apply()
  }
  const items: MenuItem[] = [
    ...(props.follow
      ? [
          {
            id: 'follow',
            label: props.follow.name,
            lead: swatch(props.follow.color),
            checked: following,
            onSelect: choose(props.follow.onSelect),
          },
        ]
      : []),
    ...palette.map((colour, index) => ({
      id: colour.name,
      label: colour.name,
      lead: swatch(colour.hex),
      checked: !following && colour.hex.toLowerCase() === props.color.toLowerCase(),
      separatorBefore: index === 0 && Boolean(props.follow),
      onSelect: choose(() => props.onChange(colour.hex)),
    })),
    {
      id: 'custom',
      label: 'Custom colour…',
      separatorBefore: true,
      onSelect: choose(() => picker.current?.showPicker()),
    },
  ]

  return (
    <span className="colour-field" ref={group}>
      <button
        type="button"
        className={props.swatchOnly ? 'colour-swatch-button' : 'select-button small'}
        title={`${title}${props.swatchOnly ? `: ${name}` : ''}`}
        {...buttonProps}
      >
        {swatch(shown)}
        {!props.swatchOnly && (
          <>
            <span className="select-value">{name}</span>
            <IconChevronDown aria-hidden="true" size={14} stroke={1.8} />
          </>
        )}
      </button>
      {props.open && <Menu label={title} anchor={button} onClose={close} className="colour-menu" items={items} />}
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
