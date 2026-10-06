import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests never load the Electron plugin.
// Only the pure core is unit-tested; it runs in plain Node.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
