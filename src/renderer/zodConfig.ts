import { z } from 'zod'

// zod speeds up parsing with generated code (new Function), which the page's
// Content Security Policy refuses (vite.config.ts); it would fall back, but
// only after a policy violation in the console. Object schemas read this
// when they are created, so main.tsx imports this module before any other.
z.config({ jitless: true })
