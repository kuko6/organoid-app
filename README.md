# Outliner

A desktop app for outlining objects (organoids, spheroids, …) in multichannel
microscopy images and measuring them. 

![The Outliner workspace: the image list on the left, a brightfield image with an outline found from three clicks inside the object and one outside, and the channel list on the right](docs/images/screenshot.webp)

Built with Electron, React, [Viv](https://github.com/hms-dbmi/viv), and
[ONNX Runtime](https://onnxruntime.ai).

## Install

Outliner runs on Macs with Apple Silicon and macOS 13 or newer.

1. Download the dmg from the
   [latest release](https://github.com/kuko6/outliner/releases/latest), open it
   and drag Outliner to Applications.
2. Open Outliner. macOS blocks it the first time, because the app isn't signed
   with an Apple Developer ID.
3. Go to System Settings, Privacy & Security, scroll down and choose **Open
   Anyway**. This is needed once per version.

The segmentation model is included.

## What it does

### Set up a project

- Choose an image folder; a pattern on the file names groups the files into images and reads fields from them (such as well, patient, or treatment).
- Start from a built-in template (BioTek Gen5, one file per channel, or
  multichannel OME-TIFF), or save your own settings as a template and share it as a json file.

### Outline

- **Auto-outline:** click inside an object and the segmentation model outlines
  it. Add clicks inside or outside, or drag a box, to correct the result.
- **Outline all images:** outline every image that has no objects yet, then
  only check and correct. Outlines the app is unsure about are marked in the
  image list. Tuned for compact spheroids, so expect more corrections on
  organoids.
- **Freehand and Polygon:** draw an outline by hand.
- **Brush:** push an outline's edge out or in.
- **Select:** move outlines and edit their points.
- Undo and redo every step. Outlines never overlap by default: a new one stops at its neighbor's edge.

### Measure

- Area, mean, median, standard deviation, minimum, maximum, sum, raw mean.
- With a threshold: the thresholded mean, the fraction above it, and the mean
  above it. Thresholds can be set globally, per field (such as per patient), or
  per image, by hand on a histogram or with Otsu or Triangle.

### Export

An exported folder contains:

| File | Contents |
| --- | --- |
| `annotations/` | One GeoJSON file of outlines per image, readable by QuPath |
| `measurements.csv` | One row per object and measured channel |
| `measurements.xlsx` | The same table, plus summary sheets (for example per well or per patient) |

Column names, their order, and the summaries are part of the project settings.

## Supported images

TIFF files (`.tif`, `.tiff`, `.ome.tif`, `.ome.tiff`), either with one channel
per file or with several channels in one file. Channel names are read from
OME or ImageJ metadata when the file has them. Only the first z-slice and time
point are used, so make projections of z-stacks first. Images are loaded whole
rather than in tiles; for whole-slide images, use
[WSI Viewer](https://github.com/kuko6/wsi-viewer).

## Keyboard shortcuts

Shortcuts follow the position of the key, so they work on any keyboard layout.

| Key | Action |
| --- | --- |
| `V` `A` `F` `P` `B` | Select, Auto-outline, Freehand, Polygon, Brush |
| `S` | Outline the object from the clicks |
| `C` or `Enter` | Keep the outline |
| `N` | Mark done and go to the next unfinished image |
| `[` `]` | Previous, next image |
| `Shift+[` `Shift+]` | Smaller, larger brush |
| `1` to `9` | Turn a channel on or off (with `Shift`: show only that channel) |
| `H` | Show or hide the outlines |
| `T` `M` | Show or hide the thresholds, the measurements |
| `0` | Fit the image to the window |
| `Cmd+Z` `Cmd+Shift+Z` | Undo, redo |
| `Cmd+E` | Export |

With Auto-outline, click inside the object, `Shift`-click or right-click
outside it, and `Shift`-drag to draw a box. Hold `Space` to pan while a drawing
tool or the brush is active.

## Development

### Requirements

- A Mac with Apple Silicon, the only platform the app is built for and tested
  on.
- Node.js 22.18 or newer.

### Run

```bash
npm install
npm run dev
```

Electron downloads its binary the first time it starts.

### Segmentation model

Auto-outline and Outline all images need a model package. Releases include it,
but it is not in this repository. Everything else works without it. A package is a folder in
`models/`, named after the model in the project's settings (`vit_t_lm` in the
built-in templates):

```
models/vit_t_lm/
  manifest.json         input recipe, and the size and SHA-256 of each graph
  encoder.onnx
  prompt_decoder.onnx
```

`vit_t_lm` is an ONNX export of the light microscopy model of the same name from
[micro-sam](https://github.com/computational-cell-analytics/micro-sam), a
Segment Anything model with a ViT-Tiny image encoder. The manifest's format is
defined in
[src/core/segmentation/modelPackage.ts](src/core/segmentation/modelPackage.ts).

### Check

```bash
npm run typecheck
npm test
```

### Package

```bash
npm run pack   # release/mac-arm64/Outliner.app
npm run dist   # release/Outliner-<version>-arm64.dmg
```

Pushing a version tag builds the dmg on GitHub and drafts a release; see
Packaging in [CLAUDE.md](CLAUDE.md).

## License and credits

Outliner is under the [MIT License](LICENSE).

Outliner contains the `vit_t_lm` model from micro-sam, by Anwai Archit and
Constantin Pape (CC BY 4.0). If you publish results made with Auto-outline,
please cite [Segment Anything for Microscopy](https://doi.org/10.1101/2023.08.21.554208).
Everything else the app is built on is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
