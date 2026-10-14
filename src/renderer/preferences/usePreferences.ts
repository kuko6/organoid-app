import { createContext, useContext } from 'react'
import { DEFAULT_PREFERENCES, type Preferences } from './preferences'

export type PreferencesContextValue = Preferences & { update: (patch: Partial<Preferences>) => void }

/** Provided by PreferencesProvider at the app's root. */
export const PreferencesContext = createContext<PreferencesContextValue>({ ...DEFAULT_PREFERENCES, update: () => {} })

/** The person's preferences (theme, colour-blind colours) and a way to change them. */
export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext)
}
