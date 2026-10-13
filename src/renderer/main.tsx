// First: it configures zod before any schema is created.
import './zodConfig'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// The design tokens first: app.css is written against them.
import './theme/tokens.css'
import './app.css'

// React StrictMode stays OFF: its dev-only double mount breaks the persistent
// Viv viewer's single-mount contract (see CLAUDE.md, deck.gl notes).
createRoot(document.getElementById('root')!).render(<App />)
