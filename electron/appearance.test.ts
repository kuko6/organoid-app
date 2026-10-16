import { describe, expect, it } from 'vitest'
import { applyReport, DEFAULT_APPEARANCE, launchBackground, parseAppearance, readReport } from './appearance'

describe('appearance', () => {
  it('starts dark until the page reports', () => {
    expect(launchBackground(DEFAULT_APPEARANCE, false)).toBe('#131315')
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE)
    expect(parseAppearance('not json')).toEqual(DEFAULT_APPEARANCE)
  })

  it('remembers the window colour per theme and follows macOS for System', () => {
    const light = applyReport(DEFAULT_APPEARANCE, { theme: 'light', resolved: 'light', background: '#f4f4f6' })
    expect(launchBackground(light, true)).toBe('#f4f4f6')
    const system = applyReport(light, { theme: 'system', resolved: 'dark', background: '#131315' })
    expect(launchBackground(system, true)).toBe('#131315')
    expect(launchBackground(system, false)).toBe('#f4f4f6')
    expect(parseAppearance(JSON.stringify(system))).toEqual(system)
  })

  it('checks what the page sends', () => {
    expect(readReport({ theme: 'light', resolved: 'light', background: '#ffffff' })).not.toBeNull()
    expect(readReport({ theme: 'sepia', resolved: 'light', background: '#ffffff' })).toBeNull()
    expect(readReport({ theme: 'light', resolved: 'light', background: 'red; x' })).toBeNull()
    expect(readReport('light')).toBeNull()
  })
})
