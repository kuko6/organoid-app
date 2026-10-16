import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, parsePreferences, resolveTheme } from './preferences'

describe('parsePreferences', () => {
  it('reads stored preferences', () => {
    expect(parsePreferences('{"theme":"light","colourBlind":true,"hints":false}')).toEqual({
      theme: 'light',
      colourBlind: true,
      hints: false,
    })
  })

  it('falls back to the defaults for missing or unreadable storage', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('42')).toEqual(DEFAULT_PREFERENCES)
  })

  it('keeps the valid fields of a partly broken entry', () => {
    expect(parsePreferences('{"theme":"sepia","colourBlind":true}')).toEqual({ theme: 'dark', colourBlind: true, hints: true })
  })
})

describe('resolveTheme', () => {
  it('follows macOS for System, else the choice', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
  })
})
