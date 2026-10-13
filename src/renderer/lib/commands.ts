import { useEffect, useRef } from 'react'

// Keyboard commands. Bindings use `KeyboardEvent.code` (the physical key),
// not `key`: on Slovak, Czech or German layouts `[`, `]` and Shift+digits
// produce other characters, but the keys sit in the same place.
//
// Commands are plain data so a keymap editor and the shortcut sheet can list
// them later; per-user overrides only need to replace `keys`.

/** `mod` is Cmd on macOS and Ctrl elsewhere. */
export type KeyBinding = { code: string; shift?: boolean; mod?: boolean }

export type Command = {
  id: string
  label: string
  keys: KeyBinding[]
  /**
   * Returning false means "nothing to do": the next command bound to the same
   * key gets a turn, and if none acts the key event is left alone.
   */
  run: () => boolean | void
}

const IS_MAC = navigator.userAgent.includes('Mac')

function matches(binding: KeyBinding, event: KeyboardEvent): boolean {
  const mod = IS_MAC ? event.metaKey : event.ctrlKey
  const otherMod = IS_MAC ? event.ctrlKey : event.metaKey
  return (
    binding.code === event.code &&
    Boolean(binding.shift) === event.shiftKey &&
    Boolean(binding.mod) === mod &&
    !otherMod &&
    !event.altKey
  )
}

/**
 * Runs commands on key presses outside text fields (where Cmd+Z and friends
 * keep their text-editing meaning). Unbound chords reach the app menu.
 */
export function useKeyboardCommands(commands: readonly Command[]): void {
  const current = useRef(commands)
  current.current = commands

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isTyping(event.target)) return
      for (const command of current.current) {
        if (!command.keys.some((key) => matches(key, event)) || command.run() === false) continue
        event.preventDefault()
        return
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/** True when the event target edits text, so shortcuts should stay out of the way. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'color', 'range'].includes(target.type)
}

const KEY_NAMES: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Space: 'Space',
  Escape: 'Esc',
  Enter: '↵',
  Backspace: '⌫',
  Delete: 'Del',
}

/** Short label for buttons and the shortcut sheet, e.g. "⇧1", "]" or "⌘Z". */
export function keyLabel(binding: KeyBinding): string {
  const name =
    KEY_NAMES[binding.code] ?? binding.code.replace(/^Digit/, '').replace(/^Key/, '').replace(/^Numpad/, '')
  const mod = binding.mod ? (IS_MAC ? '⌘' : 'Ctrl+') : ''
  return `${binding.shift ? '⇧' : ''}${mod}${name}`
}

/** Digit keys 1-9, for commands that address the n-th item. */
export const DIGIT_CODES = Array.from({ length: 9 }, (_, index) => `Digit${index + 1}`)
