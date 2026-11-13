import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrastRatio, hexToRgb, rgbToOklch, type Rgb } from '../lib/color'
import {
  ACCENT_GROUNDS,
  ACCENT_PALETTE,
  AUTO_OUTLINE,
  DEFAULT_ACCENT,
  DESIGNED_ACCENT,
  DESIGNED_STAGE_ACCENT,
  OUTLINE_PALETTE,
  accentTokens,
  autoOutline,
  shownAccent,
  stageAccent,
  stageOutline,
} from './accentColours'

const tokens = JSON.parse(readFileSync('design/system/tokens.json', 'utf8')) as {
  color: { tokens: { name: string; value: string | Record<string, string> }[] }
}
const token = (name: string, theme: string) => {
  const value = tokens.color.tokens.find((t) => t.name === name)?.value
  return typeof value === 'string' ? value : value?.[theme]
}
const contrast = (a: string, b: string) => contrastRatio(hexToRgb(a), hexToRgb(b))
const hue = (hex: string) => rgbToOklch(hexToRgb(hex))[2]

// Saturated, pale, dark and grey picks: the ones most likely to fail a ground.
const PICKS = [...ACCENT_PALETTE.map((colour) => colour.hex), '#ffff00', '#0000ff', '#ff0000', '#ffffff', '#000000', '#808080', '#123456']

describe('accentTokens', () => {
  it('measures against the grounds tokens.json defines', () => {
    for (const [theme, grounds] of Object.entries(ACCENT_GROUNDS)) {
      for (const [name, value] of Object.entries(grounds)) expect(value, `${theme} ${name}`).toBe(token(name, theme))
    }
  })

  it('keeps the design system accent in Dark (the default uses the tokens themselves)', () => {
    expect(accentTokens(DEFAULT_ACCENT, 'dark').accent).toBe(token('accent', 'dark'))
  })

  it('shows the default as the tokens have it in each theme', () => {
    for (const theme of ['dark', 'light'] as const) {
      expect(DESIGNED_ACCENT[theme]).toBe(token('accent', theme))
      expect(shownAccent(DEFAULT_ACCENT, theme)).toBe(token('accent', theme))
    }
    expect(shownAccent('#b9a2ff', 'light')).toBe(accentTokens('#b9a2ff', 'light').accent)
  })

  it("draws on the image in the Dark theme's accent, the design system's by default", () => {
    expect(DESIGNED_STAGE_ACCENT.outline).toBe(token('outline', 'dark'))
    expect(DESIGNED_STAGE_ACCENT['float-on-accent']).toBe(token('float-on-accent', 'dark'))
    expect(stageAccent(null)).toEqual({ outline: hexToRgb(token('outline', 'dark')!), onOutline: hexToRgb(token('float-on-accent', 'dark')!) })
    const violet = accentTokens('#3a1e8c', 'dark')
    expect(stageAccent('#3a1e8c')).toEqual({ outline: hexToRgb(violet.accent), onOutline: hexToRgb(violet['float-on-accent']) })
    // A dark pick is lifted until it reads on the black stage.
    expect(contrastRatio(stageAccent('#3a1e8c').outline, [0, 0, 0])).toBeGreaterThanOrEqual(4.5)
  })

  it('draws outlines in their own colour, or the accent when they follow it', () => {
    expect(stageOutline({ accent: '#b9a2ff', outline: null })).toEqual(stageAccent('#b9a2ff'))
    expect(stageOutline({ accent: '#b9a2ff', outline: '#ffffff' })).toEqual(stageAccent('#ffffff'))
    expect(stageOutline({ accent: null, outline: null })).toEqual(stageAccent(null))
  })

  it('picks the outline colour that stands out from the channels on show', () => {
    const [blue, green, red, grey] = ['#4c8dff', '#3ddc84', '#ff5a5a', '#d9d9d9'].map(hexToRgb)
    const named = (shown: Rgb[]) => OUTLINE_PALETTE.find((colour) => colour.hex === autoOutline(shown))?.name
    // Nuclei alone, a green marker alone, brightfield (pale colours vanish on its greys).
    expect(named([blue])).toBe('Lime')
    expect(named([green])).toBe('Magenta')
    expect(named([grey])).toBe('Magenta')
    // Blue with green shows cyan where they overlap, the default outline's own colour.
    expect(named([blue, green])).toBe('Magenta')
    expect(named([blue, green, red])).toBe('Magenta')
    expect(autoOutline([])).toBeNull()
  })

  it('follows the accent while no channel shows, and the pick once one does', () => {
    const preferences = { accent: '#b9a2ff', outline: AUTO_OUTLINE }
    expect(stageOutline(preferences)).toEqual(stageAccent('#b9a2ff'))
    expect(stageOutline(preferences, [hexToRgb('#3ddc84')])).toEqual(stageAccent('#ff4de1'))
  })

  it.each(PICKS)('%s reads on Dark chrome', (hex) => {
    const t = accentTokens(hex, 'dark')
    for (const ground of [token('window', 'dark')!, token('surface', 'dark')!, token('surface-raised', 'dark')!, t.selected]) {
      expect(contrast(t['accent-text'], ground)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(t['on-accent'], t.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(PICKS)('%s reads on Light chrome', (hex) => {
    const t = accentTokens(hex, 'light')
    for (const ground of [token('window', 'light')!, token('surface', 'light')!, token('surface-sunken', 'light')!]) {
      expect(contrast(t.accent, ground)).toBeGreaterThanOrEqual(3)
      expect(contrast(t['accent-text'], ground)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(t['accent-text'], t.selected)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['on-accent'], t.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps a colour that already reads as chosen, and its hue when it has to change', () => {
    expect(accentTokens('#b9a2ff', 'dark').accent).toBe('#b9a2ff')
    const light = accentTokens('#b9a2ff', 'light').accent
    expect(Math.abs(hue(light) - hue('#b9a2ff'))).toBeLessThan(4)
  })
})
