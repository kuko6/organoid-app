# Organoid in Figma

A Figma development plugin that ports the Organoid design system into Figma
and draws the app's settled screens with it, from the "Organoid" design
system and the "Organoid workspace" design canvas. Everything is editable
Figma layers: variables, styles, components with variants and properties,
and screens made of their instances.

## What it builds

**Section "Organoid · design system"**

- **Foundations:** the six principles, every colour token with its value and
  usage, the type scale, space, size, radius and the shadows.
- **Components**, in the design system's groups:
  - Actions: icons (the Tabler set the app uses), Kbd, Button, Icon button,
    Text button, Chip.
  - Forms: Input, Field, Checkbox, Radio, Segment, Segmented control,
    Switch, Choice.
  - Navigation: Step, Rail item, Rail group, Project row, Top bar,
    Image rail.
  - Data and feedback: Notice, Progress, Table cell, Stage hint.
  - Image stage: Channel row, Dock button, Menu item, Colour button, the
    Colour, Draw and Channel menus, Dock, Channel list.
  - Panels: Channel editor, Measurements panel, Threshold panel.
  - Annotations: Object label, Click (with the colour-blind safe variants),
    Vertex handle, and the annotation styles card (kept, selected, draft).
  - Overlays: Dialog (project settings), App settings.
- **Variables:** `Organoid colour` (Dark, Light, Colour-blind safe) and
  `Organoid size` (space, radius, size), named and described as in
  `tokens.json`, with the CSS variable as code syntax.
- **Styles:** `Organoid/…` text styles (the tokens.json type scale plus the
  sizes `components/bundle.css` uses) and the shadows as effect styles.

**Section "Organoid · settled screens"**

1. Workspace (outlining A1ROI1) with the C1 channel list
1b. Workspace with the seventh organoid's outline drafted (Keep is the next
    step), Thresholds and the GFP channel editor open
2. Start screen
3. New project, 1 Files
4. New project, 2 Channels
5. New project, 3 Measurement (M3, "start from the export")
6. New project, 4 Project

## Run it

1. Open the WSI Viewer Minimal Workspace file in the Figma desktop app.
2. Plugins › Development › Import plugin from manifest… and pick
   `manifest.json` in this folder.
3. Plugins › Development › Organoid settled screens.

Both sections land on the page that holds node `76:2364` (in another file,
on the current page), to the right of what is already there: the screens on
top, the design system below. Running it again replaces both sections and
updates the variables and styles in place. If a run fails, it removes what
it added and says why.

Fonts: the app uses the system font, so the plugin uses SF Pro Text and
SF Mono when they are installed, else Inter and Roboto Mono (the closing
message says which). On a Starter plan a collection has one mode, so only the
Dark colours are written (the colour-blind clicks then use the safe colours
directly); the message notes it.

## Change it

Edit `plugin.js` (the builder), `tokens.json` (the design tokens, copied from
the design system), `stage-outlines.json` (the six outlines, their numbers,
the two include clicks and the drafted outline), `ds-samples.json` (the
threshold and contrast histograms and the annotation examples from the design
system's previews) or `stage.jpg` (the image under the outlines), then run
`node build.mjs` to regenerate `code.js`, the file Figma runs.
