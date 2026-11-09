import { useRef, type KeyboardEvent } from 'react'
import { useDismiss } from './useDismiss'

/**
 * A button opening a `Menu`. `group` goes on the element holding both (a
 * click outside it closes the menu, as does Esc), `buttonProps` on the button:
 * a click toggles, and the arrow keys open, as on a macOS pop-up button.
 * The open state stays with the caller, who may need it (Esc closes the menu
 * before an editor around it).
 */
export function useMenuButton<Group extends HTMLElement>(open: boolean, setOpen: (open: boolean) => void) {
  const group = useRef<Group>(null)
  const button = useRef<HTMLButtonElement>(null)

  const close = () => {
    // Closed from inside (a choice, Esc, Tab): the keyboard carries on from the button.
    const inside = group.current?.contains(document.activeElement) ?? false
    setOpen(false)
    if (inside) button.current?.focus()
  }
  useDismiss(open, group, close)

  const buttonProps = {
    ref: button,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    onClick: () => (open ? close() : setOpen(true)),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
      event.preventDefault()
      setOpen(true)
    },
  }
  return { group, button, close, buttonProps }
}
