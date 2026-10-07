# Organoid app: agent guide

A standalone Electron app for outlining objects (organoids, spheroids, …) in
multichannel microscopy images and measuring them. It split off from the WSI
viewer (`~/Developer/wsi-viewer/electron-viv-demo`), whose minimal surface is
the source of the copied viewer and annotation code.

The full plan lives at
`~/.claude/plans/users-jakub-library-mobile-documents-co-cached-starfish.md`.

## Working agreements

- **The user tests.** Do not use computer use or other UI automation, and do
  not run long scripts yourself (the dev app, ONNX exports, benchmarks,
  `if-analysis` runs). Write the script, give the exact command in a `bash`
  block, and wait for the results.
- Quick checks are fine: `npm run typecheck` and `npm test` (seconds).
- Build for this Mac (macOS arm64) only. Distribution is the last milestone.

## Universal by design

Nothing about one lab's protocol is hardcoded. Everything workflow-specific
lives in **settings** (`src/core/settings/schema.ts`): file grouping (regex
with named groups on the filename or relative path), channels and roles,
model inputs, metrics, threshold scope, export columns. A **template** is a
saved Settings object; a **project** copies one at creation.

- Built-in templates are plain JSON in `src/core/settings/templates/`. Never
  add a code path for one protocol; extend the schema instead.
- "Kami organoids (Gen5)" must keep reproducing `~/Developer/kami/if-analysis`:
  grouping like `src/utils.py::_parse_filename`, ImageJ-style `to_uint8`, the
  thresholded-mean score, per-patient thresholds, and its GeoJSON format.
- Changing the settings shape means bumping `SETTINGS_VERSION` and adding a
  migration in `loadSettings()`.

## Layout

```
electron/          main process (window, dialogs, starts the core) and preload
src/core/          Node side; everything except process/ is pure or plain fs
  settings/        schema, validation, channel rules, built-in templates
  grouping/        groupFiles (pure) and scanFolder (fs)
  images/          TIFF decoding (readTiff), plane layout (OME/ImageJ), pixel helpers, loadImage
  annotations/     object type, polygon geometry, per-image GeoJSON files (if-analysis/QuPath shape)
  project/         project.json, recents, ProjectStore (open projects, serialised saves)
  process/         the utility process: bootstrap/transport, handlers, folder access
  protocol.ts      the typed renderer ↔ core method table
src/renderer/      React UI (browser only, no Node)
  viewer/          the persistent Viv viewer, its pixel source, the overlay contract for tools
  annotations/     per-image document (draft, undo/redo), sessions/persistence, tool hooks, layers
  workspace/       rail, channel bar, project/image hooks and their pure helpers
  wizard/, start/  new-project wizard and start screen
  commands.ts      keyboard commands (physical-key bindings)
```

The renderer never touches the filesystem; it asks the core by project and
image id. Pixel planes cross the MessagePort once per image.

## Commands

```bash
npm install
npm run dev        # Vite + Electron (the user runs this)
npm run typecheck
npm test           # vitest: pure logic in core and renderer (no DOM tests)
```

## Toolchain

Dependencies track their newest releases (Electron 44, TypeScript 7, Vite 8,
Vitest 5, React 19.3, zod 4).

- `@types/node` follows the Node major **bundled with Electron** (Electron 44
  ships Node 24), not the newest `@types/node`. Re-check it on every Electron
  major bump.
- TypeScript 7 (the native compiler) is fine here because this repo has no
  typescript-eslint. It checks side-effect imports, so CSS imports rely on
  `vite/client` in `tsconfig.json` `types`.
- Electron 44 has no install script; it downloads its binary on first run.

## Conventions

Code quality and hygiene come before UI polish: code should be reusable, easy
to extend, well organised, and commented where the *why* isn't obvious.

- One concern per module, with one owner for each piece of state. Keep
  components thin: pure logic goes in a sibling `.ts` file with a test
  (e.g. `channelDisplay.ts`, `imageGroups.ts`).
- New core functionality is a protocol method (`protocol.ts`) plus a handler
  (`process/handlers.ts`); `coreProcess.ts` stays bootstrap and transport.
- Share instead of duplicating: e.g. `channelMatcher` serves both grouping
  and image loading.
- Comments explain decisions and third-party quirks, not what the code says.
- TypeScript strict, `noUnusedLocals` / `noUnusedParameters`.
- Keyboard commands are data (`commands.ts`) bound by `KeyboardEvent.code`
  so they work on any keyboard layout and can be listed or remapped later.

## deck.gl / Viv notes

Pins: `@hms-dbmi/viv` 0.23.0 exact (Viv minors are breaking), `@deck.gl/*`
~9.4, `@luma.gl/core` ~9.4; Viv declares `~9.4` deck/luma peers, so move them
together. No `deck.gl` meta package: import from `@deck.gl/core` etc.

- Images use Viv's single-resolution `ImageLayer` (pass a one-element loader
  array) over an in-memory pixel source (`viewer/pixelSource.ts`). Viv
  re-reads pixels whenever the source or the `selections` array changes, so
  both are memoised per image; colours, windows and visibility are uniforms.
- deck.gl 9.3+ (still 9.4) view states carry `zoomX`/`zoomY` and ignore scalar
  `zoom` when present: normalise every view state (`normalizeOrthoViewState`).
- deck.gl ≥9.3.4 delays `onClick` by the double-click window: pass
  `eventRecognizerOptions: { click: { interval: 1 } }` in `deckProps`.
  `InteractiveDetailView` also turns double-click zoom off (double-click
  finishes a polygon; the drawing hook detects it itself).
- Overlay layer ids must contain `-#detail#` (`overlayLayerId`): VivViewer's
  `layerFilter` hides layers without their view's tag.
- React StrictMode stays off (its double mount breaks the single-mount viewer).
- `VivViewer` hardcodes `getCursor` (crosshair); drive cursors from CSS.
- Keep one viewer mounted for the app's lifetime; with no image it shows
  `BLANK_SOURCE` instead of unmounting.
- Use `useDevicePixels={false}` (Viv's high-level components hardcode `true`).
