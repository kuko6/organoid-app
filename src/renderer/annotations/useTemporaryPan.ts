import { useEffect, useRef, useState } from 'react'
import { isTyping } from '../lib/commands'

/**
 * Holding Space hands left-drag back to panning while a tool owns it, as in
 * most graphics apps, so the user can move around without switching tools.
 * Not while a gesture is under way, and never from a text field.
 */
export function useTemporaryPan(enabled: boolean, gestureActive: () => boolean): boolean {
  const [panning, setPanning] = useState(false)
  const gesture = useRef(gestureActive)
  gesture.current = gestureActive

  useEffect(() => {
    if (!enabled) {
      setPanning(false)
      return
    }
    const stop = () => setPanning(false)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || gesture.current() || isTyping(event.target)) return
      event.preventDefault()
      setPanning(true)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') stop()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', stop)
      stop()
    }
  }, [enabled])

  return panning
}
