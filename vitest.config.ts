import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests never load the Electron plugin.
// Only pure modules are unit-tested (core, renderer helpers, main's appearance); they run in plain Node.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'electron/**/*.test.ts'],
  },
})
