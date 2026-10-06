import { useEffect, useRef } from 'react'

// Keyboard commands. Bindings use `KeyboardEvent.code` (the physical key),
// not `key`: on Slovak, Czech or German layouts `[`, `]` and Shift+digits
// produce other characters, but the keys sit in the same place.
//
// Commands are plain data so a keymap editor and the shortcut sheet can list
// them later; per-user overrides only need to replace `keys`.

export type KeyBinding = { code: string; shift?: boolean }

export type Command = {
  id: string
  label: string
  keys: KeyBinding[]
  run: () => void
}

/** Runs commands on key presses outside text fields. Cmd/Ctrl/Alt chords are left to the app menu. */
export function useKeyboardCommands(commands: readonly Command[]): void {
  const current = useRef(commands)
  current.current = commands

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || isTyping(event.target)) return
      const command = current.current.find((candidate) =>
        candidate.keys.some((key) => key.code === event.code && Boolean(key.shift) === event.shiftKey),
      )
      if (!command) return
      event.preventDefault()
      command.run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'color'].includes(target.type)
}

const KEY_NAMES: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Space: 'Space', Escape: 'Esc' }

/** Short label for buttons and the shortcut sheet, e.g. "⇧1" or "]". */
export function keyLabel(binding: KeyBinding): string {
  const name =
    KEY_NAMES[binding.code] ?? binding.code.replace(/^Digit/, '').replace(/^Key/, '').replace(/^Numpad/, '')
  return `${binding.shift ? '⇧' : ''}${name}`
}

/** Digit keys 1-9, for commands that address the n-th item. */
export const DIGIT_CODES = Array.from({ length: 9 }, (_, index) => `Digit${index + 1}`)
