import { contrastRatio, hexToRgb, mixRgb, oklchToRgb, rgbToHex, rgbToOklch, type Rgb } from '../lib/color'
import type { NamedColour } from '../lib/channelColours'

// The person's accent colour (Settings, ⌘,). The design system's accent is
// a pair of tokens per theme (a light cyan on dark chrome, a deep one on
// light), so a chosen colour is a hue: each theme gets it as light or as dark
// as its grounds need for the design system's contrast (4.5:1 for text, 3:1
// for rings and fills), and the tokens that derive from the accent follow.

/** The design system's own accent, as the Dark theme has it; choosing it keeps the tokens as designed. */
export const DEFAULT_ACCENT = '#8ee2fa'

/** Offered by name; any other colour is "Custom". Away from the status colours (green, yellow, red). */
export const ACCENT_PALETTE: NamedColour[] = [
  { name: 'Cyan', hex: DEFAULT_ACCENT },
  { name: 'Blue', hex: '#8fb4ff' },
  { name: 'Violet', hex: '#b9a2ff' },
  { name: 'Pink', hex: '#ff9ad5' },
  { name: 'Orange', hex: '#ffb46b' },
]

/** The design system's accent per theme, as tokens.css has it (the test checks them). */
export const DESIGNED_ACCENT = { dark: DEFAULT_ACCENT, light: '#0b7aa0' }

/** The tokens.css properties a chosen accent replaces. */
export const ACCENT_TOKEN_NAMES = [
  'accent',
  'accent-text',
  'on-accent',
  'selected',
  'float-accent',
  'float-accent-soft',
  'float-on-accent',
] as const

export type AccentTokens = Record<(typeof ACCENT_TOKEN_NAMES)[number], string>

/** The image's accent tokens as designed: kept outlines, and the text on them (the tests check them). */
export const DESIGNED_STAGE_ACCENT = { outline: DEFAULT_ACCENT, 'float-on-accent': '#04131a' }

/** Offered for outlines on the image: the accent colours, and white, which reads on any channel colour. */
export const OUTLINE_PALETTE: NamedColour[] = [...ACCENT_PALETTE, { name: 'White', hex: '#ffffff' }]

/**
 * The colour on the image: kept outlines, the click tool's box and the
 * selected object's number. The stage is black in every theme, so a colour
 * takes the Dark theme's shade, whichever theme the chrome shows. RGB, for deck.gl.
 */
export function stageAccent(hex: string | null): { outline: Rgb; onOutline: Rgb } {
  if (hex === null || hex.toLowerCase() === DEFAULT_ACCENT) {
    return { outline: hexToRgb(DESIGNED_STAGE_ACCENT.outline), onOutline: hexToRgb(DESIGNED_STAGE_ACCENT['float-on-accent']) }
  }
  const tokens = accentTokens(hex, 'dark')
  return { outline: hexToRgb(tokens.accent), onOutline: hexToRgb(tokens['float-on-accent']) }
}

/** The outline colour's choice (null: the accent's) as drawn on the image. */
export function stageOutline(preferences: { accent: string | null; outline: string | null }): { outline: Rgb; onOutline: Rgb } {
  return stageAccent(preferences.outline ?? preferences.accent)
}

/** The accent a choice shows in a theme: the design system's own for the default. */
export function shownAccent(hex: string, theme: 'dark' | 'light'): string {
  return hex.toLowerCase() === DEFAULT_ACCENT ? DESIGNED_ACCENT[theme] : accentTokens(hex, theme).accent
}

/** The grounds the accent is measured against, by token: tokens.json's values (the test checks them). */
export const ACCENT_GROUNDS = {
  dark: { surface: '#1b1b1e', 'surface-raised': '#242428' },
  light: { surface: '#ffffff', 'surface-sunken': '#f2f2f5' },
}
/** How much accent tints `selected`: the design system's pairs are about 12% accent over `surface`. */
const SELECTED_TINT = 0.12
/** `float-accent-soft`: the accent at 12% (1f) alpha, as in the design system. */
const SOFT_ALPHA = '1f'

/**
 * The colour, made only as much lighter (`up`) or darker as `passes` needs;
 * a colour that already passes is kept as chosen.
 */
function adjusted(rgb: Rgb, direction: 'up' | 'down', passes: (rgb: Rgb) => boolean): Rgb {
  if (passes(rgb)) return rgb
  const [L, C, H] = rgbToOklch(rgb)
  // Between the colour (fails) and white or black (passes on these grounds).
  let [fail, pass] = direction === 'up' ? [L, 1] : [L, 0]
  for (let i = 0; i < 24; i++) {
    const mid = (fail + pass) / 2
    if (passes(oklchToRgb([mid, C, H]))) pass = mid
    else fail = mid
  }
  return oklchToRgb([pass, C, H])
}

export function accentTokens(hex: string, theme: 'dark' | 'light'): AccentTokens {
  const chosen = hexToRgb(hex)
  if (theme === 'dark') {
    const raised = hexToRgb(ACCENT_GROUNDS.dark['surface-raised'])
    // Text on the lightest chrome ground, and on its own tint there (a selected chip).
    const accent = adjusted(chosen, 'up', (c) => contrastRatio(c, raised) >= 4.5 && contrastRatio(c, mixRgb(raised, c, SELECTED_TINT)) >= 4.5)
    const [, C, H] = rgbToOklch(accent)
    // Dark text on accent fills, tinted with its hue like the design system's.
    const onAccent = rgbToHex(oklchToRgb([0.2, Math.min(C, 0.03), H]))
    const value = rgbToHex(accent)
    return {
      accent: value,
      'accent-text': value,
      'on-accent': onAccent,
      selected: rgbToHex(mixRgb(hexToRgb(ACCENT_GROUNDS.dark.surface), accent, SELECTED_TINT)),
      'float-accent': value,
      'float-accent-soft': value + SOFT_ALPHA,
      'float-on-accent': onAccent,
    }
  }
  const white = hexToRgb(ACCENT_GROUNDS.light.surface)
  const sunken = hexToRgb(ACCENT_GROUNDS.light['surface-sunken'])
  // A fill under white text, and a ring on every light ground.
  const accent = adjusted(chosen, 'down', (c) => contrastRatio(c, white) >= 4.5 && contrastRatio(c, sunken) >= 3)
  const selected = mixRgb(white, accent, SELECTED_TINT)
  // Text, also on `selected`: the design system's deeper accent-text.
  const text = adjusted(accent, 'down', (c) => contrastRatio(c, sunken) >= 4.5 && contrastRatio(c, selected) >= 4.5)
  const textValue = rgbToHex(text)
  return {
    accent: rgbToHex(accent),
    'accent-text': textValue,
    'on-accent': '#ffffff',
    selected: rgbToHex(selected),
    'float-accent': textValue,
    'float-accent-soft': textValue + SOFT_ALPHA,
    'float-on-accent': '#ffffff',
  }
}
