import { IconCheck } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { Kbd } from '../lib/Kbd'
import type { KeyBinding } from '../lib/commands'

export type DockMenuItem = {
  id: string
  label: string
  checked: boolean
  /** Drawn before the label: a channel's swatch or a tool's icon. */
  lead?: ReactNode
  binding?: KeyBinding
  onSelect: () => void
}

/** A menu opening above the dock, centred on the control that opened it, with one item checked. */
export function DockMenu(props: { label: string; items: DockMenuItem[] }) {
  return (
    <div className="dock-popover dock-menu" role="menu" aria-label={props.label}>
      {props.items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitemradio"
          aria-checked={item.checked}
          className="menu-item"
          onClick={item.onSelect}
        >
          {item.lead}
          <span>{item.label}</span>
          {item.binding && <Kbd binding={item.binding} />}
          {/* Every row keeps the tick's place, so keys line up whichever row is ticked. */}
          <span className="menu-check" aria-hidden="true">
            {item.checked && <IconCheck size={14} stroke={1.8} />}
          </span>
        </button>
      ))}
    </div>
  )
}
