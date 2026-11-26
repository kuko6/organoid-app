# Outliner: agent guide

Outliner (formerly Organoid; the repo, package and data folder keep that
name) is a standalone Electron app for outlining objects (organoids, spheroids, …) in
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
with named groups on the filename or relative path), what each well or image
holds (samples), channels and roles, model inputs, metrics, threshold scope,
export columns. A **template** is a
saved Settings object; a **project** copies one at creation.

- Built-in templates are plain JSON in `src/core/settings/templates/`. Never
  add a code path for one protocol; extend the schema instead.
- Saved templates (`settings/templateLibrary.ts`) are the same JSON, one file
  each in `<userData>/templates/`, known by name (file names are storage;
  built-in names are reserved, an imported name that is taken gets a number).
  The wizard's Files step ranks them with the built-in ones as starting points and loads,
  shares (save dialog) and removes them; its Project step and the settings
  dialog save the current settings as one. Template files cross the core
  boundary only through `dialog:openFile` / `dialog:saveFile`, which grant
  exactly the chosen file.
- "Gen5" must keep reproducing `~/Developer/kami/if-analysis`:
  grouping like `src/utils.py::_parse_filename`, ImageJ-style `to_uint8`, the
  thresholded-mean score, per-patient thresholds, and its GeoJSON format.
  Its names are the app's own (class Object, `object_id`, `n_objects`):
  if-analysis' notebooks are not a constraint, only its numbers and files.
  Its pattern reads only the well (and an ROI when there is one);
  treatment (the row) and patient (the column) are sample fields, and
  `export.columns` names the well `sample`, so measurements.csv and the
  GeoJSON properties (which use export column names) stay as they were.
- File filters (`inputs.include` / `exclude`) are lists of regex rules on
  the path below the data folder, whatever `matchOn` is, so folders can be
  skipped. The Files step edits them (`settings/fileFilters.ts`, with per-rule
  file counts), lists ignored files with the reason, and offers "skip this
  file / folder" on files the pattern doesn't match. Channels no file has
  (e.g. their files skipped) are named, with a button that removes them.
- Pattern edits go through `setPattern` (`settings/edit.ts`): a group
  renamed in place (same number of fields, compared with the last pattern
  that could be read) is renamed in every reference (image key and name,
  threshold field, summaries, column ids, navigator, samples key); references
  to groups that are gone are dropped (a lost threshold field becomes
  global). References to sample fields stay.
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
  annotations/     object type, polygon geometry, clipping and brush reshaping, file names, per-image GeoJSON files (if-analysis/QuPath shape)
  segmentation/    model packages, SAM preprocessing (bit-exact with if-analysis), ONNX Runtime, mask → outline, finding objects without clicks
  measurement/     conversions, per-object histograms, metrics, export tables, measurements/ working files
  util/            shared helpers (PromiseCache, SerialTasks, file names), Node-free
  io/              writeFileAtomic (temp file, fsync, rename), for every folder that saves
  project/         project.json, the project library, recents, ProjectStore (open projects, serialised saves)
  process/         the utility process: bootstrap/transport, handlers, folder access
  protocol.ts      the renderer ↔ core method table: a zod params schema and a result type per method
src/renderer/      React UI (browser only, no Node); App.tsx and main.tsx at the root
  lib/             used by every feature: coreClient, SaveQueue, keyboard commands (physical-key bindings), colours, Select and Menu, ColourField, NumberField, Notice
  viewer/          the persistent Viv viewer, its pixel source, the overlay contract for tools
  annotations/     per-image document (draft, undo/redo), sessions/persistence, tool hooks, layers
  measurement/     the Thresholds and Measurements panels: histogram, auto thresholds, highlight, scores
  settings/        settings editors (files, samples, channels, measurement), shared by the wizard and the Settings dialog
  workspace/       rail, dock, channel list, project/image hooks, export, and their pure helpers
  wizard/, start/  new-project wizard (Files, Samples, Channels, Measurement, Project; image folder and starting points first) and start screen
  preferences/     the person's own settings (theme, hints on the image, colour-blind colours) and the Settings dialog (⌘,)
  theme/           tokens.css (generated from the design system) and its generator
design/            the design system's repo copy (system/), mockup links, icon drafts
resources/         the app icon: icon.svg, and icon.png / icon.icns made from it by scripts/makeIcon.sh
scripts/           build-time scripts, run with node (syncTokens.ts) or sh (makeIcon.sh)
```

The renderer never touches the filesystem; it asks the core by project and
image id. Pixel planes cross the MessagePort once per image.

### Projects

- A project is a folder: `project.json`, `annotations/`, `measurements/`.
  New ones go into the app's **project library**,
  `<userData>/projects/<name>/` (`app.getPath('userData')`, which main passes
  to the core as `--user-data`; `project/projectLibrary.ts`), so data folders
  stay untouched; people want the export, not the working files. The
  wizard's "Change…" picks a parent folder instead. Either way the core names
  the folder after the project (`util/fileNames.ts`, shared with template
  files) and numbers it when taken; folder names are only storage.
- Internally every project is still its folder path (`projectDir`), wherever
  it is. Projects saved by older versions in `<data>/organoid-project/`
  (`LEGACY_PROJECT_FOLDER`) open as they are.
- project.json names the image folder relative to the project and absolute
  (`dataFolderOf`). A project whose images moved opens without images; the
  stage offers "Find the images…", which opens the settings on the Files
  tab, where `ImageFolderField` changes the folder (also when it is found).
  The new folder is part of the dialog's draft and saves like a regrouping:
  `reconfigureProject` takes it as `dataRoot`, only a folder granted by a
  dialog, and the reopened project grants it. Outlines and statuses follow
  image names, so they come back.
- "New project…" opens the wizard straight away; its first question (Files
  step, `wizard/ImageFolder.tsx`) is the image folder, and the other steps
  wait for it. Choosing or changing it rescans; an unedited starting point
  and name follow the folder. Projects already made from it, including an
  old one inside it, are offered to open (`projectsForData`). The picker
  says the project is saved apart from the images (`chooseImageFolder`;
  macOS shows a picker's `message`, not its title). Exports open their
  picker in the data folder, not the hidden project folder.
- The start screen lists recent projects, then library projects missing
  from that list (`listProjects` in `recents.ts`; those show no progress
  until opened). Library projects never drop off the recent list, and their
  row moves them to the Trash; other rows are only forgotten. A listed
  project whose `project.json` is gone leaves the list if it was in the
  library (deleted in Finder); any other shows as "can't be found" (its
  drive may only be disconnected) and can only be removed from the list.
- The core may always read the library; other folders need a dialog, or an
  entry in the recent list. Show in Finder (Settings dialog) and Move to
  Trash run in main (`project:reveal`, `project:trash`, since the utility
  process has no `shell`). Main reveals only folders holding a `project.json`
  and trashes only those directly in the library, after a native confirm.
### Saving

- Nothing has a Save button. Outlines are sent to the core on every committed
  change; project.json parts (`display`, `statuses`, `lastImage`,
  `thresholds`, `settings`) 400 ms after the last edit, each part whole.
  Both go through `lib/saveQueue.ts`: a key (image id, part) is saved only
  once its newest save succeeded, and a failed one is sent again (every 5 s,
  with the next change, when the workspace is left). The top bar names what
  isn't saved (`workspace/saveProblem.ts`) until it is.
- The core writes each file's saves in the order asked (`util/serialTasks.ts`)
  and atomically (`io/writeFileAtomic.ts`).
- Closing the window or quitting: the page sends pending project parts on
  `beforeunload` (`useProjectFile.ts`). On quit main does not kill the core:
  at `will-quit` it sends `shutdown`, and the core exits once every page's
  port has closed and no request is being handled (`coreProcess.ts`); main
  kills it after 5 s. A write that matters must therefore be awaited by its
  handler; background work (measurement refresh) is dropped.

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
  picker switches them. Outline all images has its own mapping
  (`find.inputs`, below), which the dock never changes. Requests carry the mapping (not read from the saved
  file), and workspace settings patches may not change grouping or channels
  (only `reconfigureProject` does, see the settings dialog below).
- Prompts follow SAM (`samPrompts.ts`, `samModel.ts`): one click picks the
  best-scored of the three multimask candidates, more prompts use the
  single-mask token, and the first candidate agreeing with every click wins.
  When none does, the chosen mask's low-resolution logits go back in as
  `mask_input` with the same points (up to two passes, kept only while fewer
  clicks are ignored). The answer's `unmetPoints` are counted on the finished
  outline (2 px forgiven at its edge), since one piece, filled holes and
  clipping can drop or swallow a click the mask agreed with; the notice
  (`renderer/annotations/promptNotice.ts`) names them.
- The Click tool's prompts live in the image's annotation document
  (`annotationDocument.ts`) with the objects and the draft, under one
  undo history: each change to the clicks is a step, a model's answer is not
  (it belongs to the click that asked), so Undo takes back one click with
  its outline and Backspace in the Click tool is that same undo
  (`undoPrompts`, only when the last step was a click). A model draft never
  outlives its clicks: clearing them drops it; keeping it, deleting it or
  drawing another outline clears them. Segment on prompt doesn't ask again
  for a draft that came back with its clicks (undo, redo, another image).
- The renderer keeps one `segment` request out at a time
  (`usePromptSegmentation.ts`): stale answers are dropped anyway, so what is
  asked meanwhile becomes one request for the newest prompts. Segmenting on
  prompt waits until a dragged point is dropped.
- Mask → outline (`maskOutline.ts`): the piece under the first + point,
  holes filled, Gaussian-smoothed by `settings.segmentation.smoothing` (0 =
  exact mask), traced at 0.5, simplified to ≤160 vertices by raising the
  tolerance (never by thinning, which chops outlines), then offset (≤1 px,
  vertices clamped to the image) to enclose the piece's pixel count. Smoothing
  never changes what the object is: a small object starts at the sigma a
  disc of its area can take (a blur moves a curved edge in by about
  sigma² / 2r), and whenever the finished outline would be more than 2% off
  the piece's area (a part pinched off, a piece narrower than the blur) the
  blur is tried again weaker, down to the exact outline. Where it splits a
  piece, the loop around that + point is the one tried. The blur only sums
  pixels within its reach of an edge, so its cost follows the perimeter. The
  strength counts pixels of the model's mask (`maskCell` in `samPrompts.ts`:
  the decoder draws on a 256 grid over the longest side, 7.7 px on a 1960 px
  image; `samModel.ts` converts to image px), because an outline's wobble is
  that grid's and a strength in image px would suit one image size only. It
  is chosen in the Channels step's Auto-outline section
  (`renderer/settings/outlineSmoothing.ts`) and applies to new outlines.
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

### Outline all images

- "Outline all images", at the top of the image list
  (`workspace/OutlineAllControl.tsx`, with the run's progress and summary;
  the top bar had no room), outlines every image that isn't done and has no
  objects (`outlineTargets`), so people only check and correct (Brush, N). It
  shows in every project that can outline, greyed out with the reason when no
  image is left, so people find it. Made for
  compact spheroids like the reference project `#26B0551282` (one dark
  spheroid per image in BF, often cut by the image edge); halo/migration
  spheroids and organoids are not tuned for. Its choices are their own
  section of the Channels step, after Auto-outline's, and its channels
  (`find.inputs`) are its own: one image is best clicked on BF, another on
  DAPI, and switching the dock for that mustn't change a run (settings
  without them, from version 8 or a template, start from Auto-outline's,
  `withFindInputs` in `schema.ts`; `setFindInput` drops a compared channel
  that becomes the input).
- Per image (core `findObjects`, `segmentation/findObjects.ts`): locate on the
  first of its channels (`objectCandidates.ts`: stretch like the SAM input,
  ~256 px grid, blur, the image border's side is background, pieces
  holes-filled, under `find.minArea` or touching 3+ edges dropped). Dark
  objects on a bright background (bright field) are split off with Otsu, as
  their uneven light leaks into a lower threshold (H2's corner), and miss the
  paler rim, so the outline they expect is the piece grown by `RIM_CELLS` (2
  cells); bright ones on a dark background (a stain) are cut a quarter of the
  way up from the background (`EDGE_SHARE`), where Otsu would keep only the
  bright core (DAPI pieces vs hand outlines: 0.958, Otsu 0.879). The model
  gets a box plus a + point at the piece's deepest cell, and the point alone;
  of all its masks the one agreeing best on average with the expected shapes
  wins (`overlapOrder`, `outlineCandidate`, through the usual
  `maskToOutline`). The expected shapes are the piece's own and, with
  `find.compare` (a channel where the whole object shows, e.g. DAPI; "Also
  compares with" in its section), that channel's piece of
  the same object (`expectedShapes`, IoU ≥ 0.5). With such a piece the box is
  drawn around both shapes, `BOX_MARGIN` (4) cells wider (`expectedBox`), so
  the outline has less background to spill into (A1's loose cells); if the
  outline then runs along a side of it (`boxContact`, `BOX_CONTACT` cells) the
  box cut the object off, and the piece's box padded by 12.5% (`paddedBox`) is
  used instead, as it always is without one (a bright-field piece misses the
  rim, and a box drawn from it made 8 outlines worse). Then up to three
  correction clicks, as a person adds them (`correctionClick`): a + in the
  deepest part every expected shape has and the outline misses, or a − in the
  deepest part none has and it takes in, at least `CORRECTION_DEPTH` (6) cells
  deep, each kept only if the outline then agrees at least `CORRECTION_GAIN`
  (0.005) better (they fixed G5, B1 and C3; a click that makes things worse,
  as on E5's lobe, is undone, and one gaining less, as A1's at the top, can
  still move the whole outline). An outline agreeing
  under `DOUBTFUL_BELOW` (0.9) is "doubtful":
  saved with it (`AnnotationObject.doubtful`, a GeoJSON property the export
  leaves out), named in the run's summary and marked "!" in the image list
  (`needsCheck`) until the outline is changed (`commitPoints` drops it) or
  the image is marked done. Projects open with those images listed
  (`AnnotationFiles.tally`); saves keep the list current
  (`useAnnotationSessions`). `find.objects` keeps the largest or every
  piece. The core decodes only the input and compared channels and caches
  neither the image nor the embedding, so the image being worked on stays
  cached. The model sees only its own input: on DAPI, or bright field and
  DAPI as RGB, its outlines were worse (0.92, 0.95).
- The renderer drives it one image at a time (`annotations/outlineAll.ts`,
  `useOutlineAll.ts`): results go into the image's document as one undo step
  (`addObjects`, source `auto`, with their prompts) only while it has no
  objects, draft or clicks, then save like any edit. Stop drops the answer on
  its way; leaving the workspace stops the run.
- Evaluation against a project's own outlines (~70 s for 40 images):
  `ORGANOID_EVAL_PROJECT=<project folder> npx vitest run
  src/core/segmentation/findObjects.test.ts -t "real project" --silent=false`
  (vitest hides the table without `--silent=false`;
  `ORGANOID_EVAL_COMPARE=<channel>|none` overrides `find.compare`). It prints
  IoU and area ratio per image for the located piece, Outline all images and
  the prompts it is made of. On the reference project (2026-11-18): Outline
  all images with DAPI 0.976 mean, 0.979 median, 0.930 worst, area ×0.999 ±
  0.016; bright field alone 0.973, 0.975, 0.934, ×0.994 ± 0.015; two people
  0.976 mean, 0.952 worst, ×1.006 ± 0.015. `RIM_CELLS`, `EDGE_SHARE`,
  `CORRECTION_DEPTH`, `CORRECTION_GAIN`, `BOX_MARGIN` and `DOUBTFUL_BELOW`
  were set on these same 40 images.

### Editing outlines

- Freehand (F; `useDrawing.ts`, `freehandStrokes.ts`) may take several
  strokes: letting go within 12 screen px of the start closes the outline
  (as one stroke always did), letting go elsewhere pauses it, and the next
  drag or click draws on from its end, joined by a straight line. A dashed
  line shows the closing edge; Enter, a double-click or the start point
  closes it (as the draft), C closes and keeps it, Backspace takes back a
  stroke. Tools don't see the zoom, so the
  screen distance uses the scale measured from the stroke's own samples.
  Space pans between strokes and between polygon points, not mid-drag.
- The Brush tool (B; `core/annotations/brush.ts`, `useBrushEditing.ts`)
  is the main way to correct an outline, kept or draft, as QuPath's brush
  is: a drag that starts inside an outline adds what the disc sweeps to it,
  one that starts outside takes it away from the outline whose edge is
  nearest (`brushTarget`; polygon union and difference, so untouched
  stretches keep their vertices). The stroke's outline becomes the
  selection; nothing has to be selected first. The result is always one
  ring: holes are dropped, of several pieces the largest stays, and the
  brush never erases an outline. A stroke is one undo step, fitted like any
  edit (overlap rule, image border), then simplified to within 3% of the
  brush radius (0.25 to 1 px). It only reshapes: it does not start outlines.
- The brush's size is its width in image px, so a stroke does the same at
  any zoom (a size on screen surprised: zooming changed what it did). It is
  one of a few widths (`annotations/brushSize.ts`), picked beside the Brush
  button while it is the tool (`workspace/BrushSizePicker.tsx`, like
  Auto-outline's channel) or with ⇧[ / ⇧] ([ and ] step through images),
  and kept with the person's preferences, not the project. Its ring is
  dashed where a drag would take away. Like the drawing tools it keeps
  drags for itself; Space pans. It was tried inside the Select tool first
  (brush near the selected outline, pan elsewhere, Cmd-drag to move) and
  was confusing there.
- The Select tool (`useShapeEditing.ts`) stays for selecting, moving an
  outline (drag inside it) and its vertices.

### Samples

- What each image holds is `settings.samples` (`core/settings/samples.ts`),
  separate from reading the file names: the pattern only says where the
  well (or sample) is, since what row and column mean changes with every
  experiment (a co-culture plate split its columns by cell line, which no
  pattern can say). Samples are given per value of one pattern field
  (`key`, usually the well). Each sample field lists its values with where
  they apply (`at`: key values, or well ranges "A1:H6", written back as
  rectangles by `compressKeys`), and may start from the well's row letter or
  column number (`from`) where nothing is listed. Wells parse however they
  are written ("B05" is B5, rows up to AF for 1536 plates).
- `groupFiles` adds the sample fields to every image's `fields`, after the
  pattern's, so thresholds (`thresholds.field`), summary sheets, export
  columns and the image list follow them like any field
  (`settingsFields` in `columns.ts` is the full list; the image key and name
  stay pattern fields). Sample field names can't repeat a pattern field or
  an export column of its own (`channel`, `object`, `threshold`, metrics…).
- Left-out images (`leaveOut.at`): skipped by grouping (ignored with reason
  `left-out`), or, with `measure`, kept and marked in a `left_out` column
  ("yes" / "no") and kept out of summary sheets unless `inSummaries`
  (`countsInSummaries`, applied in `tables.ts`).
- Edits (`assignSampleValue`, `renameSampleValue`, `setLeftOut`, field
  renames that follow every reference) work on the expanded set of key
  values (`knownKeys`: the images', the plate's, and the wells the samples
  name), so places for wells without an image survive.
- The Samples step (`renderer/settings/SamplesStep.tsx`, logic in
  `samplesView.ts`) groups the files without the samples
  (`useSampleImages`), so left-out images can be taken back in. When the
  key values are wells it draws the smallest standard plate that holds them
  (`PlateLayout.tsx`, the design system's PlateLayout: one field at a time,
  click or drag to paint, a row letter or column number fills it, ⌘V pastes
  a plate map from Excel, values in `--value-1` … `--value-6` with their
  names written in the well); otherwise a table, one row per key value
  (`SampleTable.tsx`). Edits are functional updates (`onUpdate`), so a fast
  drag loses no well.

### Measurement

- Each image has a working file `measurements/<image>.json`: per object its
  own pixel count (the area, which needs no channel) and per measured
  channel (role `measure`) a histogram of converted values plus raw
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
  Thresholds panel (T, `renderer/measurement/ThresholdPanel.tsx`) edits them for the open image's scope value (and
  lists every value), one channel at a time as in ImageJ's Threshold dialog:
  its histogram (`valueHistogram.ts`; the whole image in grey, the objects
  in the channel colour: the selected one (shared with the annotation tools;
  a table row selects it), else all together; each with its share at or
  above the cutoff; linear, or log on request) is clicked or dragged to set the
  cutoff, or an automatic suggestion from the image's histogram is picked
  (`autoThreshold.ts`: Otsu, Triangle; bright signal on a dark background),
  while its pixels at or above it are highlighted live
  (`thresholdHighlight.ts`, a BitmapLayer under the annotations). The
  Measurements panel (M, `MeasurementsPanel.tsx`, below Thresholds in one
  column) lists the image's objects with their area and one metric per
  channel (`objectScores.ts`), numbered as the export numbers them and as
  drawn on the outlines while it is open (`annotations/objectLabels.ts`). A
  channel whose metric needs a missing threshold shows "–" (the export scores
  it with 0 and reports it) with "Set threshold…". Scores come from
  `measureObjects`: the core measures the committed objects rounded as the
  file stores them, so the panel shows what the export writes; metrics and
  cutoffs apply in the renderer.
- Tables (`measurement/tables.ts`) are laid out by `settings.export`:
  `columns` renames (also `object`, exported as `object_id` unless renamed
  (`defaultColumnName`), `n_images`, `n_objects`), `columnOrder`,
  `hidden` (columns left out of the measurements table, still carried by
  summaries; metrics are removed from `measurement.metrics` instead),
  and `summaries` (named sheets grouped `by` fields, weighted per object or
  per image). Rows are per object and measured channel, or per object
  (`rowsPerChannel`) when only object metrics (`isObjectMetric`: area) are
  chosen or nothing is measured; then there is no channel or threshold
  column, the Measurement step leaves out brightness and cutoffs, and the
  workspace has no Thresholds panel. Summaries average object metrics once
  (`mean_area`), channel metrics per channel. Summaries carry fields constant within a group (a sample's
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
- An open project edits the wizard's Files, Samples, Channels and Measurement steps
  (`renderer/settings/`) in the workspace's Settings dialog (`ProjectSettingsDialog.tsx`, a draft
  saved as a whole). Measurement changes are an ordinary settings patch.
  Grouping, sample or channel changes (`changesGrouping`) go through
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
  Both come from the person's preferences (`preferences/`): System, Dark or
  Light, an accent colour, and colour-blind friendly colours (with whether the stage shows its
  next-step hint), kept in the page's localStorage
  so `main.tsx` applies them before the first paint. A chosen accent is a hue
  (`preferences/accentColours.ts`): each theme lightens or darkens it until it
  meets the design system's contrast, and it replaces the accent tokens inline
  on `<html>`; the default leaves tokens.css as designed. Outlines, the click
  box and the selected label on the image take the outline colour, which
  follows the accent unless chosen, in its Dark shade (`stageOutline`), as
  the stage is black in every theme. "Automatic" picks it per image from
  the channels on show (`autoOutline`: the palette colour farthest in OKLab
  from every shade those channels and their pairwise blends can show). The
  outline style is Line or Filled (a light tint inside). The workspace
  resolves all of it once (`annotations/useOutlineLook.ts`) for the outline
  and number layers. Hiding the outlines (H, the row under the channels in
  `ChannelList`) is workspace state, never saved; the draft, the clicks and
  the selected object still show. The page reports the
  theme and its `window` colour to main (`electron/appearance.ts`), which
  sets the native window, title bar and dialogs to it and keeps a copy in
  `<userData>/appearance.json`, so the next launch opens in that colour
  instead of flashing dark. They belong to the person, not a project. Settings… (⌘,) in the app menu (`electron/main.ts`)
  or the start screen's gear opens them. Colour-blind mode changes only the
  clicks for now (channel colours are still to be designed); deck.gl draws
  them, so their colours and + and − marks read `usePreferences()`.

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
- New core functionality is a protocol method (`protocol.ts`: a params schema
  and a result type) plus a handler (`process/handlers.ts`); `coreProcess.ts`
  stays bootstrap and transport. It parses every request with its schema, so
  handlers get checked params and never parse their own. The page is not
  trusted: `updateProject` takes only the parts in `ProjectPatchSchema`
  (`project/projectParts.ts`, strict), because the data folder in project.json
  is granted to the core when a project opens.
- Share instead of duplicating: e.g. `channelMatcher` serves both grouping
  and image loading.
- Comments explain decisions and third-party quirks, not what the code says.
- TypeScript strict, `noUnusedLocals` / `noUnusedParameters`.
- Keyboard commands are data (`lib/commands.ts`) bound by `KeyboardEvent.code`
  so they work on any keyboard layout and can be listed or remapped later.
- Dropdowns are `lib/Select.tsx`, never a native `<select>` (macOS draws its
  menu in system colours, and options can't hold a swatch). Every menu is
  `lib/Menu.tsx` opened through `useMenuButton`: one look, arrow keys,
  type-ahead, Tab and Esc. A field's menu is a popover in the top layer,
  anchored with CSS anchor positioning, so dialogs and tables don't clip it.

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
