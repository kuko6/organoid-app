// The person's own settings (Settings, ⌘,, and the brush size in the dock):
// how the app looks and handles for them, never what a project measures.
// Kept in the page's localStorage, so they are read synchronously before the
// first render (no flash of the wrong theme) and stay on this Mac's user
// profile. Pure, apart from the storage helpers.

import { DEFAULT_BRUSH_SIZE, isBrushSize, type BrushSize } from '../annotations/brushSize'
import { ACCENT_TOKEN_NAMES, AUTO_OUTLINE, accentTokens } from './accentColours'

export type ThemeChoice = 'system' | 'dark' | 'light'

/** How kept outlines are drawn: their edge only, or with the inside tinted too. */
export type OutlineStyle = 'line' | 'filled'

export type Preferences = {
  theme: ThemeChoice
  /** The Colour-blind safe stage colours, and + and − marks on clicks. */
  colourBlind: boolean
  /** The hint at the top of the image saying what to do next (Auto-outline). */
  hints: boolean
  /** "#rrggbb" for the chrome's accent (made lighter or darker per theme); null keeps the design system's. */
  accent: string | null
  /**
   * "#rrggbb" for outlines on the image; null follows the accent, and
   * `AUTO_OUTLINE` picks the colour that stands out from the channels on show.
   */
  outline: string | null
  outlineStyle: OutlineStyle
  /** The Brush tool's width in image px, chosen in the dock. */
  brushSize: BrushSize
}

/** Dark until someone chooses otherwise: the workspace is designed dark first. */
export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  colourBlind: false,
  hints: true,
  accent: null,
  outline: null,
  outlineStyle: 'line',
  brushSize: DEFAULT_BRUSH_SIZE,
}

const STORAGE_KEY = 'organoid.preferences'
const THEMES: readonly ThemeChoice[] = ['system', 'dark', 'light']
const OUTLINE_STYLES: readonly OutlineStyle[] = ['line', 'filled']

/** Stored text back to preferences; anything unreadable falls back to the defaults, field by field. */
export function parsePreferences(text: string | null): Preferences {
  let stored: unknown = null
  try {
    stored = text ? JSON.parse(text) : null
  } catch {
    return DEFAULT_PREFERENCES
  }
  if (typeof stored !== 'object' || stored === null) return DEFAULT_PREFERENCES
  const { theme, colourBlind, hints, accent, outline, outlineStyle, brushSize } = stored as Record<string, unknown>
  return {
    theme: THEMES.includes(theme as ThemeChoice) ? (theme as ThemeChoice) : DEFAULT_PREFERENCES.theme,
    colourBlind: typeof colourBlind === 'boolean' ? colourBlind : DEFAULT_PREFERENCES.colourBlind,
    hints: typeof hints === 'boolean' ? hints : DEFAULT_PREFERENCES.hints,
    accent: hexOr(accent, DEFAULT_PREFERENCES.accent),
    outline: outline === AUTO_OUTLINE ? AUTO_OUTLINE : hexOr(outline, DEFAULT_PREFERENCES.outline),
    outlineStyle: OUTLINE_STYLES.includes(outlineStyle as OutlineStyle)
      ? (outlineStyle as OutlineStyle)
      : DEFAULT_PREFERENCES.outlineStyle,
    brushSize: isBrushSize(brushSize) ? brushSize : DEFAULT_PREFERENCES.brushSize,
  }
}

function hexOr(value: unknown, fallback: string | null): string | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback
}

/** The theme to show: System follows macOS. */
export function resolveTheme(theme: ThemeChoice, systemDark: boolean): 'dark' | 'light' {
  if (theme === 'system') return systemDark ? 'dark' : 'light'
  return theme
}

export function loadPreferences(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function savePreferences(preferences: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Storage unavailable: the choice still applies until the app closes.
  }
}

export function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * Puts the preferences on <html>, where tokens.css picks them up, and tells
 * main the theme and its window colour (the native window behind the page,
 * and the colour the next launch opens with).
 */
export function applyPreferences(preferences: Preferences, systemDark: boolean): void {
  const root = document.documentElement
  const resolved = resolveTheme(preferences.theme, systemDark)
  // Buttons fade their colours on hover; without this pause they would fade
  // into the new theme while the surfaces around them switch at once.
  const pause = document.createElement('style')
  pause.textContent = '*,*::before,*::after{transition:none !important}'
  document.head.append(pause)
  root.dataset.theme = resolved
  if (preferences.colourBlind) root.dataset.colourVision = 'safe'
  else delete root.dataset.colourVision
  // Inline on <html>, so they win over tokens.css for whichever theme is showing.
  const accent = preferences.accent === null ? null : accentTokens(preferences.accent, resolved)
  for (const name of ACCENT_TOKEN_NAMES) {
    if (accent) root.style.setProperty(`--${name}`, accent[name])
    else root.style.removeProperty(`--${name}`)
  }
  // Reading layout applies the new colours while the pause is in place.
  void document.body.offsetHeight
  requestAnimationFrame(() => requestAnimationFrame(() => pause.remove()))
  const background = getComputedStyle(root).getPropertyValue('--window').trim()
  window.organoid?.reportAppearance({ theme: preferences.theme, resolved, background })
}
