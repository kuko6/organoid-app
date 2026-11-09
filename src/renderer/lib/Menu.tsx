import { IconCheck } from '@tabler/icons-react'
import { Fragment, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import type { KeyBinding } from './commands'
import { Kbd } from './Kbd'
import { isTypeAheadKey, moveActive, typeAheadMatch } from './menuNavigation'

export type MenuItem = {
  id: string
  label: string
  /** A choice, ticked when on. Leave it out for an action ("Custom colour…"). */
  checked?: boolean
  /** Drawn before the label: a channel's swatch or a tool's icon. */
  lead?: ReactNode
  binding?: KeyBinding
  disabled?: boolean
  title?: string
  /** A line above this row, between groups. */
  separatorBefore?: boolean
  onSelect: () => void
}

/** How long typed letters add up to one type-ahead query, as in macOS menus. */
const TYPE_AHEAD_MS = 700

/**
 * The app's menu: rows with an optional swatch or icon, a key and a tick
 * column kept on every row so keys and ticks line up. It is mounted while
 * open and takes the focus (the ticked row, else the first); the arrows,
 * Home, End and typed letters move it, Enter or Space picks, Tab closes
 * (`onClose`). Esc and clicks outside belong to the owner (`useMenuButton`).
 *
 * With an `anchor` it opens in the top layer under that element (above it
 * when there is no room), so no scrolling dialog or table clips it and it is
 * at least as wide as the anchor; without one, CSS places it.
 */
export function Menu(props: {
  label: string
  items: MenuItem[]
  className?: string
  anchor?: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const rows = useRef<(HTMLButtonElement | null)[]>([])
  const typed = useRef({ query: '', at: -Infinity })
  const anchorName = `--menu-${useId().replace(/[^\w-]/g, '')}`
  const enabled = props.items.map((item) => !item.disabled)
  // Rows with keys run those keys' commands, so letters stay with the commands there.
  const typeAhead = !props.items.some((item) => item.binding)

  // Once per opening: show it, then focus the ticked row.
  useLayoutEffect(() => {
    const element = menu.current
    const anchor = props.anchor?.current
    if (element && anchor) {
      anchor.style.setProperty('anchor-name', anchorName)
      element.style.setProperty('position-anchor', anchorName)
      element.showPopover()
    }
    const ticked = props.items.findIndex((item) => item.checked && !item.disabled)
    rows.current[ticked >= 0 ? ticked : enabled.indexOf(true)]?.focus()
    return () => {
      anchor?.style.removeProperty('anchor-name')
    }
  }, [])
  rows.current.length = props.items.length

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const active = rows.current.findIndex((row) => row === document.activeElement)
    const moved = moveActive(event.key, active, enabled)
    let handled = true
    if (moved !== undefined) rows.current[moved]?.focus()
    else if (event.key === 'Tab') props.onClose()
    else if (typeAhead && isTypeAheadKey(event)) {
      const recent = event.timeStamp - typed.current.at < TYPE_AHEAD_MS
      const query = (recent ? typed.current.query : '') + event.key
      typed.current = { query, at: event.timeStamp }
      const match = typeAheadMatch(
        query,
        props.items.map((item) => item.label),
        enabled,
        active,
      )
      if (match !== undefined) rows.current[match]?.focus()
    } else handled = false
    if (!handled) return
    // Not on to the keyboard commands: an arrow or a letter here belongs to the menu.
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      ref={menu}
      className={`menu${props.className ? ` ${props.className}` : ''}`}
      role="menu"
      aria-label={props.label}
      popover={props.anchor ? 'manual' : undefined}
      onKeyDown={onKeyDown}
    >
      {props.items.map((item, index) => (
        <Fragment key={item.id}>
          {item.separatorBefore && <div className="menu-separator" role="separator" />}
          <button
            ref={(row) => {
              rows.current[index] = row
            }}
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            className="menu-item"
            tabIndex={-1}
            disabled={item.disabled}
            title={item.title}
            onClick={item.onSelect}
            // The pointer and the keyboard share one highlight: the focused row.
            onPointerMove={(event) => {
              if (document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true })
            }}
          >
            {item.lead}
            <span>{item.label}</span>
            {item.binding && <Kbd binding={item.binding} />}
            <span className="menu-check" aria-hidden="true">
              {item.checked && <IconCheck size={14} stroke={1.8} />}
            </span>
          </button>
        </Fragment>
      ))}
    </div>
  )
}
