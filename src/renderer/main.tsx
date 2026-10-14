// First: it configures zod before any schema is created.
import './zodConfig'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// The design tokens first: app.css is written against them.
import './theme/tokens.css'
import './app.css'
import { applyPreferences, loadPreferences, systemPrefersDark } from './preferences/preferences'

// The person's theme before the first paint, so a light theme doesn't flash dark.
applyPreferences(loadPreferences(), systemPrefersDark())

// React StrictMode stays OFF: its dev-only double mount breaks the persistent
// Viv viewer's single-mount contract (see CLAUDE.md, deck.gl notes).
createRoot(document.getElementById('root')!).render(<App />)
