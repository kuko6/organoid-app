import { contrastRatio, hexToRgb, mixRgb, oklchToRgb, rgbToHex, rgbToOklch, type Rgb } from '../lib/color'
import type { NamedColour } from '../lib/channelColours'

// The person's accent colour (Settings, ⌘,). The design system's accent is
// a pair of tokens per theme (a light cyan on dark chrome, a deep one on
// light), so a chosen colour is a hue: each theme gets it as light or as dark
// as its grounds need for the design system's contrast (4.5:1 for text, 3:1
// for rings and fills), and the tokens that derive from the accent follow.
// The outline colour on the image is chosen the same way, or picked from the
// channels on show.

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

/**
 * Offered for outlines on the image: the accent colours, white, which reads
 * on any channel colour, and two vivid ones for images the pale ones get
 * lost on (brightfield, several channels at once).
 */
export const OUTLINE_PALETTE: NamedColour[] = [
  ...ACCENT_PALETTE,
  { name: 'White', hex: '#ffffff' },
  { name: 'Magenta', hex: '#ff4de1' },
  { name: 'Lime', hex: '#b8f23c' },
]

/** The `outline` preference that picks the colour from the channels on show (`autoOutline`). */
export const AUTO_OUTLINE = 'auto'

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

type Lab = [number, number, number]

function oklab(rgb: Rgb): Lab {
  const [L, C, H] = rgbToOklch(rgb)
  return [L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]
}

/** How far a colour is from every shade between black and `colour`: a channel shows all of them. */
function distanceFromShades(point: Lab, colour: Lab): number {
  const along = point[0] * colour[0] + point[1] * colour[1] + point[2] * colour[2]
  const length = colour[0] ** 2 + colour[1] ** 2 + colour[2] ** 2
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, along / length))
  return Math.hypot(point[0] - t * colour[0], point[1] - t * colour[1], point[2] - t * colour[2])
}

/**
 * The outline colour that stands out most on an image showing channels in
 * these colours: the palette colour (as drawn on the image) farthest, in
 * OKLab, from anything the image can show there, which is every shade of each
 * channel and of each pair of channels added together, as the viewer blends
 * them. With no channel on show there is nothing to stand out from: null.
 */
export function autoOutline(shown: readonly Rgb[]): string | null {
  if (shown.length === 0) return null
  const grounds = shown.map(oklab)
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      grounds.push(oklab(shown[i].map((value, channel) => Math.min(255, value + shown[j][channel])) as Rgb))
    }
  }
  let best: { hex: string; score: number } | null = null
  for (const { hex } of OUTLINE_PALETTE) {
    const colour = oklab(stageAccent(hex).outline)
    // Every shade of a channel includes black, the stage itself.
    const score = Math.min(...grounds.map((ground) => distanceFromShades(colour, ground)))
    if (!best || score > best.score) best = { hex, score }
  }
  return best!.hex
}

/**
 * The outline colour's choice as drawn on the image: a chosen colour, the
 * accent's (null), or the one picked for the channels on show (`AUTO_OUTLINE`;
 * the accent's while no channel shows).
 */
export function stageOutline(
  preferences: { accent: string | null; outline: string | null },
  shown: readonly Rgb[] = [],
): { outline: Rgb; onOutline: Rgb } {
  const chosen = preferences.outline === AUTO_OUTLINE ? autoOutline(shown) : preferences.outline
  return stageAccent(chosen ?? preferences.accent)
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
