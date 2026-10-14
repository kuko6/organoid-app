// The person's own settings (Settings, ⌘,): how the app looks to them, never
// what a project measures. Kept in the page's localStorage, so they are read
// synchronously before the first render (no flash of the wrong theme) and
// stay on this Mac's user profile. Pure, apart from the storage helpers.

export type ThemeChoice = 'system' | 'dark' | 'light'

export type Preferences = {
  theme: ThemeChoice
  /** The Colour-blind safe stage colours, and + and − marks on clicks. */
  colourBlind: boolean
}

/** Dark until someone chooses otherwise: the workspace is designed dark first. */
export const DEFAULT_PREFERENCES: Preferences = { theme: 'dark', colourBlind: false }

const STORAGE_KEY = 'organoid.preferences'
const THEMES: readonly ThemeChoice[] = ['system', 'dark', 'light']

/** Stored text back to preferences; anything unreadable falls back to the defaults, field by field. */
export function parsePreferences(text: string | null): Preferences {
  let stored: unknown = null
  try {
    stored = text ? JSON.parse(text) : null
  } catch {
    return DEFAULT_PREFERENCES
  }
  if (typeof stored !== 'object' || stored === null) return DEFAULT_PREFERENCES
  const { theme, colourBlind } = stored as Record<string, unknown>
  return {
    theme: THEMES.includes(theme as ThemeChoice) ? (theme as ThemeChoice) : DEFAULT_PREFERENCES.theme,
    colourBlind: typeof colourBlind === 'boolean' ? colourBlind : DEFAULT_PREFERENCES.colourBlind,
  }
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

/** Puts the preferences on <html>, where tokens.css picks them up. */
export function applyPreferences(preferences: Preferences, systemDark: boolean): void {
  const root = document.documentElement
  root.dataset.theme = resolveTheme(preferences.theme, systemDark)
  if (preferences.colourBlind) root.dataset.colourVision = 'safe'
  else delete root.dataset.colourVision
}
