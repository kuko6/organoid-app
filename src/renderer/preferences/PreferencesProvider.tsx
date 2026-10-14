import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { applyPreferences, loadPreferences, savePreferences, systemPrefersDark } from './preferences'
import { PreferencesContext, type PreferencesContextValue } from './usePreferences'

/**
 * The one owner of the person's preferences: saves each change and keeps
 * <html> in step with it, including macOS switching between light and dark
 * while the theme is System.
 */
export function PreferencesProvider(props: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(loadPreferences)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const change = () => setSystemDark(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])

  useEffect(() => applyPreferences(preferences, systemDark), [preferences, systemDark])
  useEffect(() => savePreferences(preferences), [preferences])

  const value = useMemo<PreferencesContextValue>(
    () => ({
      ...preferences,
      update: (patch) => setPreferences((current) => ({ ...current, ...patch })),
    }),
    [preferences],
  )
  return <PreferencesContext.Provider value={value}>{props.children}</PreferencesContext.Provider>
}
