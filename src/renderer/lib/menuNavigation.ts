// Keyboard movement in a menu, as in a macOS pop-up menu: the arrows step
// over disabled rows and stop at the ends (no wrapping), Home and End jump to
// the first and last row, and typing jumps to a row by its first letters.

/** The row a key moves to from `active`, or undefined when the key doesn't move. */
export function moveActive(key: string, active: number, enabled: readonly boolean[]): number | undefined {
  switch (key) {
    case 'ArrowDown':
      return step(active, 1, enabled) ?? active
    case 'ArrowUp':
      return step(active, -1, enabled) ?? active
    case 'Home':
      return step(-1, 1, enabled)
    case 'End':
      return step(enabled.length, -1, enabled)
    default:
      return undefined
  }
}

/** The first enabled row after `from` in `direction`. */
function step(from: number, direction: 1 | -1, enabled: readonly boolean[]): number | undefined {
  for (let index = from + direction; index >= 0 && index < enabled.length; index += direction) {
    if (enabled[index]) return index
  }
  return undefined
}

/**
 * The row whose label starts with what has been typed, searching on from the
 * active row and around. Typing one letter again moves on to the next row
 * with that letter, as macOS does; a longer query keeps the active row while
 * it still matches.
 */
export function typeAheadMatch(
  query: string,
  labels: readonly string[],
  enabled: readonly boolean[],
  active: number,
): number | undefined {
  if (!query) return undefined
  const wanted = query.toLocaleLowerCase()
  const repeated = [...wanted].every((char) => char === wanted[0])
  // Repeating one letter cycles through the rows starting with it.
  const prefix = repeated ? wanted[0]! : wanted
  const start = repeated ? active + 1 : Math.max(active, 0)
  for (let offset = 0; offset < labels.length; offset++) {
    const index = (start + offset) % labels.length
    if (enabled[index] && labels[index]!.toLocaleLowerCase().startsWith(prefix)) return index
  }
  return undefined
}

/** True for a key that types a character (no Cmd, Ctrl or Alt), which type-ahead takes. */
export function isTypeAheadKey(event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey
}
