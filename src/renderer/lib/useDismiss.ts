import { useEffect, useRef, type RefObject } from 'react'

/**
 * Closes something open (a menu, an editor) on Esc, which then goes no
 * further (not even to a dialog around it), and unless `outside` is false on
 * a click outside `container`.
 */
export function useDismiss(
  open: boolean,
  container: RefObject<HTMLElement | null>,
  close: () => void,
  options: { outside?: boolean } = {},
): void {
  const outsideToo = options.outside ?? true
  // The latest callback, so listeners are set up only when it opens.
  const latestClose = useRef(close)
  latestClose.current = close
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) latestClose.current()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // preventDefault too: a modal <dialog> around it would close on the same Esc.
      event.preventDefault()
      event.stopPropagation()
      latestClose.current()
    }
    if (outsideToo) document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open, container, outsideToo])
}
