import { defineConfig, type Plugin } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import react from '@vitejs/plugin-react'

/**
 * The page's Content Security Policy, as a <meta> tag (a page loaded from a
 * file gets no response headers to carry it). Everything the page loads is
 * its own bundle, so anything else (a script injected through data the app
 * displays, say) is refused. Styles allow inline: React and deck.gl set style
 * attributes. In dev, Vite needs an inline script (React refresh) and a
 * WebSocket for live reload; builds get neither.
 */
function contentSecurityPolicy(): Plugin {
  let dev = false
  return {
    name: 'content-security-policy',
    configResolved(config) {
      dev = config.command === 'serve'
    },
    transformIndexHtml() {
      const policy = [
        "default-src 'self'",
        `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        // data: lets deck.gl load inline icons (the click marks); it reaches nothing outside the page.
        `connect-src 'self' data:${dev ? ' ws:' : ''}`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ')
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
    },
  }
}

export default defineConfig({
  // The built page is loaded from a file (loadFile), so its assets must be
  // relative; the default '/assets/...' would point at the filesystem root.
  base: './',
  // The licences of every bundled library, shipped with the app (electron-builder.yml).
  build: { license: { fileName: 'licenses.md' } },
  plugins: [
    contentSecurityPolicy(),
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
            license: { fileName: 'licenses.md' },
            rolldownOptions: {
              // Native addon (.node binary + dylib): loaded from node_modules
              // at runtime, never bundled. electron-builder.yml unpacks it
              // from the asar and keeps only the macOS binaries.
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
