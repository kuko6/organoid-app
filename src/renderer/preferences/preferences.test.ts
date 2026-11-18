import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, parsePreferences, resolveTheme } from './preferences'

describe('parsePreferences', () => {
  it('reads stored preferences', () => {
    expect(parsePreferences('{"theme":"light","colourBlind":true,"hints":false,"accent":"#B9A2FF","outline":"#ffffff","outlineStyle":"filled","brushSize":64}')).toEqual({
      theme: 'light',
      colourBlind: true,
      hints: false,
      accent: '#b9a2ff',
      outline: '#ffffff',
      outlineStyle: 'filled',
      brushSize: 64,
    })
    expect(parsePreferences('{"outline":"auto"}').outline).toBe('auto')
  })

  it('falls back to the defaults for missing or unreadable storage', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('42')).toEqual(DEFAULT_PREFERENCES)
  })

  it('keeps the valid fields of a partly broken entry', () => {
    expect(parsePreferences('{"theme":"sepia","colourBlind":true,"accent":"teal","outline":3,"outlineStyle":"dotted","brushSize":13}')).toEqual({
      theme: 'dark',
      colourBlind: true,
      hints: true,
      accent: null,
      outline: null,
      outlineStyle: 'line',
      brushSize: 32,
    })
  })
})

describe('resolveTheme', () => {
  it('follows macOS for System, else the choice', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
  })
})
