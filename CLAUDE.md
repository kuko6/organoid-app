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
- Saved templates (`settings/templateLibrary.ts`) are the same JSON, one file
  each in `<userData>/templates/`, known by name (file names are storage;
  built-in names are reserved, an imported name that is taken gets a number).
  The wizard's Template step ranks them with the built-in ones and loads,
  shares (save dialog) and removes them; its Project step and the settings
  dialog save the current settings as one. Template files cross the core
  boundary only through `dialog:openFile` / `dialog:saveFile`, which grant
  exactly the chosen file.
- "Lab organoids (Gen5)" must keep reproducing `~/Developer/kami/if-analysis`:
  grouping like `src/utils.py::_parse_filename`, ImageJ-style `to_uint8`, the
  thresholded-mean score, per-patient thresholds, and its GeoJSON format.
- File filters (`inputs.include` / `exclude`) are lists of regex rules on
  the path below the data folder, whatever `matchOn` is, so folders can be
  skipped. The Files step edits them (`settings/fileFilters.ts`, with per-rule
  file counts), lists ignored files with the reason, and offers "skip this
  file / folder" on files the pattern doesn't match.
- The pattern can be found in the file names (`grouping/inferGrouping.ts`,
  pure): the skeleton every name shares (token LCS from the most typical
  name; names of another shape are outliers), the gaps as fields, then the
  channel (few values, each image has each once; stain words or a `ch`/`w`
  prefix decide), the image key (fewest fields that tell files apart), and
  dependent or noise fields left unnamed. Wells (`B5`) become nested
  well/row/column groups. Field names come from a template group capturing
  the same text (so Gen5 files get the Lab template's sample/treatment/patient),
  else the letters before the field (`ROI12` → roi). `settings/suggestGrouping.ts`
  applies it to a template (channels from the templates' rules, dangling field
  references dropped); the Files step's "Suggest from files" runs it, and
  `rankTemplates` offers each template with it when its own pattern fits worse.
- Fields (`settings/fields.ts`) are renamed everywhere at once (pattern,
  image key and name, threshold field, summaries, columns, code names).
  `valueNames` (field → code → name, e.g. patient 5 → GAL60) says what codes
  stand for. Codes hold within one series of experiments, so the names live
  in settings (a template per series; projects keep their copy), outside
  `inputs` so editing them is a plain patch. The export adds a `<field>_name`
  column (id `<field>:name`) after the field, threshold lists and the image
  list show the names, and codes the files use without a name count against
  a template in the ranking.
- Per-image files (annotations, measurements) are named after the image, so
  names must give distinct file names (`imageFileKey`: case-insensitive, as
  macOS is). `fileNameClashes` finds the ones that don't; the wizard and the
  settings dialog refuse them (`groupingProblems`), and `ProjectStore.storageName`
  refuses to read or write such an image in a project that has them anyway
  (the export skips it and says so).
- Changing the settings shape means bumping `SETTINGS_VERSION` and adding a
  step to `migrateSettings()` (`SettingsSchema` runs it, so project files
  migrate too).

## Layout

```
electron/          main process (window, dialogs, starts the core) and preload
src/core/          Node side; everything except process/ is pure or plain fs
  settings/        schema, validation, channel rules, built-in templates
  grouping/        groupFiles (pure) and scanFolder (fs)
  images/          TIFF decoding (readTiff), plane layout (OME/ImageJ), pixel helpers, loadImage
  annotations/     object type, polygon geometry, file names, per-image GeoJSON files (if-analysis/QuPath shape)
  segmentation/    model packages, SAM preprocessing (bit-exact with if-analysis), ONNX Runtime, mask → outline
  measurement/     conversions, per-object histograms, metrics, export tables, measurements/ working files
  util/            shared helpers (PromiseCache), Node-free
  io/              writeFileAtomic (temp file, fsync, rename), for every folder that saves
  project/         project.json, recents, ProjectStore (open projects, serialised saves)
  process/         the utility process: bootstrap/transport, handlers, folder access
  protocol.ts      the typed renderer ↔ core method table
src/renderer/      React UI (browser only, no Node); App.tsx and main.tsx at the root
  lib/             used by every feature: coreClient, keyboard commands (physical-key bindings), colours, NumberField
  viewer/          the persistent Viv viewer, its pixel source, the overlay contract for tools
  annotations/     per-image document (draft, undo/redo), sessions/persistence, tool hooks, layers
  measurement/     the measurement panel: threshold histogram, auto thresholds, highlight, scores
  settings/        settings editors (files, channels, measurement), shared by the wizard and the Settings dialog
  workspace/       rail, dock, channel list, project/image hooks, export, and their pure helpers
  wizard/, start/  new-project wizard (template step, then the settings editors) and start screen
  theme/           tokens.css (generated from the design system) and its generator
design/            the design system's repo copy (system/), mockup links, icon drafts
scripts/           build-time scripts, run with node (syncTokens.ts)
```

The renderer never touches the filesystem; it asks the core by project and
image id. Pixel planes cross the MessagePort once per image.
If the core process stops, main tells the page (`core-exited`): pending and
later calls fail, and the app offers a reload, which starts a new core. If
the page crashes, main asks (Reload / Quit) instead of leaving it blank.
The window shows only the app's own page: main refuses new windows,
navigation and every permission except clipboard writes, and
`vite.config.ts` adds a Content Security Policy (strict in builds; dev allows
Vite's inline script and live reload). zod runs jitless (`zodConfig.ts`,
imported first) so it never tries `new Function`.

### Segmentation models

- A model package is a folder `models/<settings.segmentation.model>/` in
  this repo (git-ignored; e.g. `models/vit_t_lm`) with `manifest.json`,
  `encoder.onnx` and `prompt_decoder.onnx`. Main passes the folder to the core
  (`--models-dir`); a packaged app will read it from its resources. if-analysis
  writes packages: `uv run --with onnx --with onnxruntime python -m
  model_export.export_sam_onnx --output <folder>`; `model_export.check_sam_onnx`
  compares ONNX with PyTorch.
- The manifest's input recipe must keep matching if-analysis'
  `sam_prompt_worker.py`: percentile stretch, Pillow bilinear resize, float32
  normalisation (`segmentation/samPreprocess.ts`, tested against Pillow/numpy
  references in `fixtures/`). Set `ORGANOID_SAM_FIXTURE` to a
  `check_sam_onnx --fixture` folder to also test a full real image.
- `settings.segmentation.inputs` maps model slots to channels; the dock's
  picker switches them. Requests carry the mapping (not read from the saved
  file), and workspace settings patches may not change grouping or channels
  (only `reconfigureProject` does, see the settings dialog below).
- Mask → outline (`maskOutline.ts`): the piece under the first + point,
  holes filled, Gaussian-smoothed by `settings.segmentation.smoothing` (px;
  0 = exact mask), traced at 0.5, simplified to ≤160 vertices by raising the
  tolerance (never by thinning, which chops outlines), then offset (≤1 px,
  vertices clamped to the image) to enclose the piece's pixel count. A piece the smoothing would erase
  (under half its area left) keeps its exact outline.
- Overlap `clip`: one rule for every outline, a polygon difference against
  the committed objects (`annotations/clip.ts`, `polyclip-ts`); the outline
  being made or changed yields, and where it would cross a neighbour it runs
  exactly along its edge. `segment` requests carry the image's outlines:
  `maskToOutline` first removes their pixels from the mask (pixel-centre
  rule, `annotations/raster.ts`, so the piece and its pixel count are the new
  object's own), then cuts the finished outline out of them. A + point inside
  an existing object is an error. The renderer applies the same cut to drawn
  outlines, finished edits and on commit. Outlines also stay on the image:
  drawn ones are clipped to it (`clipToImage`), drags stop at its border.
- `onnxruntime-node` is a native addon: external in the core bundle
  (`vite.config.ts`), loaded with `createRequire`.
- Export (`project/projectExport.ts`): a new dated folder
  (`export-<date>-<time>`) inside a chosen one, laid out like if-analysis'
  output: `annotations/` (clean GeoJSON, `annotations/export.ts`),
  `measurements.csv` and `measurements.xlsx`. Features and table rows number
  objects by index order under the export's object column. Coordinates are
  the stored ones, pixel x at [x, x + 1), which QuPath and if-analysis both
  read (if-analysis shifts by −0.5 for `skimage.draw.polygon`). Problems if-analysis
  would refuse (no pixels, shared pixels) and missing thresholds are reported.

### Measurement

- Each image has a working file `measurements/<image>.json`: per object and
  measured channel (role `measure`) a histogram of converted values plus raw
  sums, and the image's background (median raw value outside every object,
  numpy's median). It is stamped with the outlines, conversion and channels
  it was measured from, and with the image's files (path, channel, size,
  modification time: `images/imageSource.ts`), since image ids follow names
  and a regrouping or a replaced file can put other pixels behind one id; the
  core's decoded-image and embedding caches use the same key. A stale or
  missing one is measured again. Saving
  annotations refreshes it in the background once saves pause; it is measured
  from the outlines read back from the saved file (0.01 px), exactly what the
  export and if-analysis see.
- `imagej-8bit` is if-analysis `to_uint8` with the same float64 operations in
  the same order; the score (`thresholded_mean`) sums whole numbers and
  divides once, as numpy does, so both match bit for bit.
- Thresholds live in project.json `thresholds` (scope value → channel →
  cutoff, `*` for global), in the measurement domain and inclusive
  (`measurement/thresholds.ts` picks an image's scope value). The
  measurement panel (M, `renderer/measurement/`) edits them for the open image's scope value (and
  lists every value), one channel at a time as in ImageJ's Threshold dialog:
  its histogram (`valueHistogram.ts`; the whole image in grey, the objects
  in the channel colour: the selected one (shared with the annotation tools;
  a table row selects it), else all together; each with its share at or
  above the cutoff; linear, or log on request) is clicked or dragged to set the
  cutoff, or an automatic suggestion from the image's histogram is picked
  (`autoThreshold.ts`: Otsu, Triangle; bright signal on a dark background),
  while its pixels at or above it are highlighted live
  (`thresholdHighlight.ts`, a BitmapLayer under the annotations). It also
  lists the image's scores. Those come from `measureObjects`: the core measures the
  committed objects rounded as the file stores them, so the panel shows
  exactly what the export writes; metrics and cutoffs apply in the renderer.
- Tables (`measurement/tables.ts`) are laid out by `settings.export`:
  `columns` renames (also `object`, `n_images`, `n_objects`, `<field>:name`), `columnOrder`,
  and `summaries` (named sheets grouped `by` fields, weighted per object or
  per image). Summaries carry fields constant within a group (a sample's
  patient). Rows and groups sort like Python strings (`ROI10` < `ROI2`). The
  CSV writes numbers like Python's csv module; the workbook (`write-excel-file`)
  follows the notebook's `write_excel` (frozen header, widths 12-24). The
  column layout (`settings/columns.ts`, `measurementColumnIds`) is shared
  with the wizard.
- The wizard's Measurement step (`renderer/settings/MeasurementStep.tsx`) edits the
  conversion, metrics, threshold scope and channels, column names and order,
  and summary sheets, through `core/settings/edit.ts` and `core/settings/columns.ts`.
  Its texts (`measurementOptions.ts`) are written for biologists: what an
  option does to their numbers, not how it is computed.
- An open project edits the wizard's Files, Channels and Measurement steps
  (`renderer/settings/`) in the workspace's Settings dialog (`ProjectSettingsDialog.tsx`, a draft
  saved as a whole). Measurement changes are an ordinary settings patch.
  Grouping or channel changes (`changesGrouping`) go through
  `reconfigureProject`: the workspace unmounts (its pending saves go first),
  the core saves and opens the project again with the new grouping. Before
  that the dialog says which images keep their names (annotations and
  statuses follow names; files of dropped images stay on disk) and moves
  thresholds and display to renamed channels (`settingsChanges.ts`).
  Thresholds are never rewritten otherwise; the dialog warns when a new
  conversion or threshold scope leaves them meaning something else.
- Coordinates: the viewer and stored files put pixel x at [x, x + 1); SAM and
  skimage put pixel centres on integers. Prompts shift by −0.5 going in, mask
  outlines by +0.5 coming out (`samPrompts.ts`, `maskOutline.ts`).

## Design

The UI follows the Organoid design system: designed in a claude.ai artifact
(https://claude.ai/artifact/2YqCCCFezmCUyrQT9hS49J), copied into
`design/system/`, mocked up in Figma (link in `design/README.md`, which also
has the workflow and a map from design components to app files).

- Before changing UI, read `design/system/README.md` and the component's
  `design/system/components/<Name>/README.md`. Its rules (one accent for
  "here", a dark stage in every theme, labels on dock buttons, shortcuts shown,
  copy written for biologists) apply to new screens too.
- Colours, sizes, radii, shadows and type come from the tokens in
  `src/renderer/theme/tokens.css` (`var(--surface)`, `font: var(--type-body)`),
  not literals. That file is generated: change the design system, sync
  `design/system/`, run `npm run design:tokens`. A test fails when they drift.
- `design/system/` is a snapshot of the artifact; never edit it by hand. To
  sync, read the artifact's `project/` files and overwrite the copy.
- Themes: `data-theme='dark' | 'light'` on `<html>` (dark is the default);
  colour-blind mode is `data-colour-vision='safe'`, combinable with either.

## Commands

```bash
npm install
npm run dev        # Vite + Electron (the user runs this)
npm run typecheck
npm test           # vitest: pure logic in core and renderer (no DOM tests)
npm run design:tokens  # regenerate src/renderer/theme/tokens.css from design/system/tokens.json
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
- A file's name says what it is: `PascalCase.tsx` a component, `useThing.ts`
  a hook, `camelCase.ts` logic, and `camelCase.test.ts` the tests of that one
  module. A `.ts` file exporting a class is `PascalCase.ts` (e.g.
  `viewer/InteractiveDetailView.ts`, a deck.gl subclass).
- New core functionality is a protocol method (`protocol.ts`) plus a handler
  (`process/handlers.ts`); `coreProcess.ts` stays bootstrap and transport.
- Share instead of duplicating: e.g. `channelMatcher` serves both grouping
  and image loading.
- Comments explain decisions and third-party quirks, not what the code says.
- TypeScript strict, `noUnusedLocals` / `noUnusedParameters`.
- Keyboard commands are data (`lib/commands.ts`) bound by `KeyboardEvent.code`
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
- Keep one viewer mounted while a project is open: the workspace owns it
  (a new one per opened project), switching images only swaps its source,
  and with no image it shows `BLANK_SOURCE` instead of unmounting.
- Use `useDevicePixels={false}` (Viv's high-level components hardcode `true`).
