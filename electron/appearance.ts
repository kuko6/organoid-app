// What the window looks like before the page paints. The person's theme lives
// in the page's localStorage, which main can't read before the window exists,
// so the page reports it (theme choice and the `window` token's colour) and
// main keeps a copy in <userData>/appearance.json for the next launch. Pure,
// apart from the file helpers.

import { readFileSync, writeFileSync } from 'node:fs'

export type ThemeChoice = 'system' | 'dark' | 'light'

export type Appearance = {
  theme: ThemeChoice
  /** The `window` token's colour per resolved theme, as the page last reported it. */
  backgrounds: { dark?: string; light?: string }
}

/** The page's report: its theme choice, the theme it resolved to and its window colour. */
export type AppearanceReport = { theme: ThemeChoice; resolved: 'dark' | 'light'; background: string }

// Until the page has reported once: the design system's `window` token in
// each theme (tokens.css), and dark as the app's default theme.
const FALLBACK_BACKGROUNDS = { dark: '#131315', light: '#f4f4f6' }
export const DEFAULT_APPEARANCE: Appearance = { theme: 'dark', backgrounds: {} }

const THEMES: readonly ThemeChoice[] = ['system', 'dark', 'light']
const COLOUR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i

export function parseAppearance(text: string | null): Appearance {
  try {
    const stored: unknown = text ? JSON.parse(text) : null
    if (typeof stored !== 'object' || stored === null) return DEFAULT_APPEARANCE
    const { theme, backgrounds } = stored as Record<string, unknown>
    const colours = typeof backgrounds === 'object' && backgrounds !== null ? (backgrounds as Record<string, unknown>) : {}
    const colour = (value: unknown) => (typeof value === 'string' && COLOUR.test(value) ? value : undefined)
    return {
      theme: THEMES.includes(theme as ThemeChoice) ? (theme as ThemeChoice) : DEFAULT_APPEARANCE.theme,
      backgrounds: { dark: colour(colours.dark), light: colour(colours.light) },
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

/** A report from the page, checked (it crosses IPC), or null. */
export function readReport(value: unknown): AppearanceReport | null {
  if (typeof value !== 'object' || value === null) return null
  const { theme, resolved, background } = value as Record<string, unknown>
  if (!THEMES.includes(theme as ThemeChoice)) return null
  if (resolved !== 'dark' && resolved !== 'light') return null
  if (typeof background !== 'string' || !COLOUR.test(background)) return null
  return { theme: theme as ThemeChoice, resolved, background }
}

/** The stored appearance with a report applied. */
export function applyReport(appearance: Appearance, report: AppearanceReport): Appearance {
  return { theme: report.theme, backgrounds: { ...appearance.backgrounds, [report.resolved]: report.background } }
}

/** The window's colour at launch: System follows macOS, as the page will. */
export function launchBackground(appearance: Appearance, systemDark: boolean): string {
  const resolved = appearance.theme === 'system' ? (systemDark ? 'dark' : 'light') : appearance.theme
  return appearance.backgrounds[resolved] ?? FALLBACK_BACKGROUNDS[resolved]
}

export function loadAppearance(file: string): Appearance {
  try {
    return parseAppearance(readFileSync(file, 'utf8'))
  } catch {
    return DEFAULT_APPEARANCE
  }
}

export function saveAppearance(file: string, appearance: Appearance): void {
  try {
    writeFileSync(file, `${JSON.stringify(appearance, null, 2)}\n`)
  } catch (cause) {
    // Only the next launch's first frame depends on it.
    console.error('Could not save the window appearance', cause)
  }
}
