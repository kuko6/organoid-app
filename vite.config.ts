import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        // The core utility process builds beside main as dist-electron/core.js.
        entry: {
          main: 'electron/main.ts',
          core: 'src/core/process/coreProcess.ts',
        },
        vite: {
          build: {
            rolldownOptions: {
              // Native addon (.node binary + dylib): loaded from node_modules
              // at runtime, never bundled. Packaging it is the distribution
              // milestone's job.
              external: ['onnxruntime-node'],
            },
          },
        },
      },
      preload: {
        input: path.join(import.meta.dirname, 'electron/preload.ts'),
      },
      // The renderer runs with nodeIntegration off, so it must stay a pure
      // browser bundle. Do NOT enable the renderer Node polyfill: it injects
      // __require("child_process") shims that crash at runtime.
    }),
  ],
})
