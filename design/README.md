# Design

How the app should look and read, and where each piece of that lives.

| What | Where | Role |
|---|---|---|
| Design system | [Organoid design system](https://claude.ai/artifact/2YqCCCFezmCUyrQT9hS49J) (private claude.ai artifact) | Where the rules, tokens and components are designed and edited |
| Repo copy | `design/system/` | What the code follows; versioned with it |
| Generated CSS | `src/renderer/theme/tokens.css` | The tokens as CSS custom properties; never edited by hand |
| Mockups | [Figma: WSI Viewer, Minimal Workspace](https://www.figma.com/design/766aNedAmL85iUio03a53T/WSI-Viewer-%E2%80%94-Minimal-Workspace?node-id=76-2364) | Screens composed from the system |
| App icon | `resources/icon.svg` | The chosen icon; `scripts/makeIcon.sh` renders `icon.png` (the Dock in development) and `icon.icns` (the packaged app) |
| App icon drafts | `design/icon-drafts/` | SVG drafts and a size preview |
| Mockup exports | `design/mockups/` | PNG/WebP exports of Figma frames, for when Figma can't be read |

## design/system

A copy of the design system's text files:

- `README.md`: the brand book. Principles, voice and copy, colour, type, layout, shape, motion, icons, accessibility. Read it before changing any UI.
- `tokens.json`: every colour (per theme), type style, spacing step, radius, shadow and size, each with a usage note.
- `components/<Name>/README.md`: what the component is for, its parts and the rules for using it. `preview.html` is the reference markup; it renders styled only on the artifact page, which loads the tokens and `components/bundle.css` around it.
- `components/bundle.css`: the reference styles (`og-*` classes). Port what a screen needs into the app's CSS; don't import this file.
- `assets/Icons/README.md`: which Tabler icon goes where. The app draws them with `@tabler/icons-react`.

## design/mockups

Exports of the Figma frames, named after what they show. Figma's own tools are rate-limited on the Starter plan, so an export here is the reliable way to hand a screen over. The placeholder grey behind the outlines stands in for a microscopy image; the stage itself is black.

- `topbar.webp`: the workspace top bar.
- `thresholds-panel.png`: the Thresholds panel.
- `workspace-auto-outline-menu.webp`: the workspace with Auto-outline selected and its channel menu open.
- `workspace-clicks-measurements.webp`: clicks placed (Outline is the suggested next step), the Measurements panel open, object numbers on the outlines.

## Tokens in the app

`src/renderer/theme/tokens.css` defines every token as `--<name>`:

- Colours and shadows for the first theme on `:root` (dark), with overrides under `[data-theme='light']` on `<html>`.
- Colour-blind mode combines with either theme, so it is its own attribute: `[data-colour-vision='safe']`.
- Spacing, radii, sizes and font stacks (`--font-sans`, `--font-mono`).
- Type styles as `font` shorthands: `font: var(--type-body)`, plus `--type-display-tracking` where a style has letter spacing.

`src/renderer/theme/designTokens.ts` generates it, and its test fails when `tokens.css` and `design/system/tokens.json` disagree.

## Changing the design

1. Change the design system: on its page, or ask Claude to change it. A Figma frame (PNG export, copied CSS values, or a link) is a good brief. Say whether a change is a rule or a one-off.
2. Sync it into the repo: ask Claude to "sync the design system into design/system". Claude reads the artifact, overwrites `design/system/` with it, then runs:
   ```bash
   npm run design:tokens
   npm test
   ```
3. Implement the screens that changed, against `design/system/` and the mockup.

The artifact is where design happens; `design/system/` is a snapshot of it. Never edit the snapshot by hand, or the next sync overwrites it.

## Components in the app

| Design system | App today |
|---|---|
| Topbar | `workspace/Topbar.tsx` (`exportSummary.ts`, `saveProblem.ts`) |
| ImageRail | `workspace/ImageRail.tsx` (`railView.ts`), `workspace/OutlineAllControl.tsx` (`outlineAllSummary.ts`) |
| Dock | `workspace/Dock.tsx` (`dockState.ts`), `workspace/ModelInputPicker.tsx`, `workspace/BrushSizePicker.tsx`; its menus are `lib/Menu.tsx` |
| StageHint | `workspace/StageHint.tsx` (texts in `dockState.ts`) |
| ChannelList | `workspace/ChannelList.tsx`, `lib/ColourField.tsx`, `workspace/ContrastPlot.tsx` (`contrastWindow.ts`) |
| ThresholdPanel | `measurement/ThresholdPanel.tsx`, `measurement/ThresholdHistogram.tsx` |
| MeasurementsPanel | `measurement/MeasurementsPanel.tsx` (`objectScores.ts`) |
| AnnotationStyles | `annotations/useAnnotationLayers.ts`, `annotations/useObjectLabelLayer.ts` (object numbers), `annotations/useOutlineLook.ts` (outline colour and style) |
| ProjectList | `start/StartScreen.tsx` (`recentProjects.ts`) |
| Steps | `settings/Steps.tsx` (wizard and Project settings dialog) |
| Choice | `wizard/StartingPoint.tsx` (starting-point cards) |
| Notice | `lib/Notice.tsx` |
| Table | `.table-scroll` in the wizard steps; `settings/ExportPreview.tsx` (column menus, drag to reorder) |
| TextField, Chip, Button | `.field`, `.chip`, `button` styles in `app.css`, used across `wizard/` and `settings/`; the select is `lib/Select.tsx` (with `lib/Menu.tsx`, `lib/useMenuButton.ts`), never a native `<select>` |
| Dialog | `settings/ProjectSettingsDialog.tsx` |
| Fold | `settings/Fold.tsx` (How file names are read, More options, Skip or keep files, Save as a template) |
| PlateLayout | `settings/PlateLayout.tsx` in `settings/SamplesStep.tsx` (`samplesView.ts`); `settings/SampleTable.tsx` for images that aren't wells |
| AppSettings | `preferences/AppSettingsDialog.tsx` (`preferences.ts`, `PreferencesProvider.tsx`) |

Paths are under `src/renderer/`.
