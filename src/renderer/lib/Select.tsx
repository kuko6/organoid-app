import { IconChevronDown } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { Menu } from './Menu'
import { useMenuButton } from './useMenuButton'

export type SelectOption<T extends string> = {
  value: T
  label: string
  /** Drawn before the label, in the field and the menu: a channel's swatch. */
  lead?: ReactNode
  /** A longer explanation, as the row's tooltip. */
  title?: string
}

/**
 * The app's dropdown, in place of `<select>`: a field showing the chosen
 * option that opens the app's menu below it, so a choice looks the same in
 * every theme, on the stage and in dialogs, and options can carry a swatch.
 *
 * `label` names it for screen readers (with the chosen option) and names its
 * menu, so put it beside a visible label rather than inside a `<label>`, which
 * would replace that name.
 */
export function Select<T extends string>(props: {
  label: string
  value: T | undefined
  options: SelectOption<T>[]
  onChange: (value: T) => void
  /** Shown while no option is chosen. */
  placeholder?: string
  /** The rail's and panels' compact size. */
  small?: boolean
  title?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const { group, button, close, buttonProps } = useMenuButton<HTMLSpanElement>(open, setOpen)
  const chosen = props.options.find((option) => option.value === props.value)
  const shown = chosen?.label ?? props.placeholder ?? ''

  return (
    <span className={`select${props.className ? ` ${props.className}` : ''}`} ref={group}>
      <button
        type="button"
        className={`select-button${props.small ? ' small' : ''}`}
        aria-label={`${props.label}: ${shown}`}
        title={props.title ?? chosen?.title}
        {...buttonProps}
      >
        {chosen?.lead}
        <span className={chosen ? 'select-value' : 'select-value placeholder'}>{shown}</span>
        <IconChevronDown aria-hidden="true" size={14} stroke={1.8} />
      </button>
      {open && (
        <Menu
          label={props.label}
          anchor={button}
          onClose={close}
          items={props.options.map((option) => ({
            id: option.value,
            label: option.label,
            lead: option.lead,
            title: option.title,
            checked: option.value === props.value,
            onSelect: () => {
              close()
              if (option.value !== props.value) props.onChange(option.value)
            },
          }))}
        />
      )}
    </span>
  )
}
