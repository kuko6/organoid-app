# Organoid settled screens in Figma

A Figma development plugin that draws the app's six settled screens, taken
from the "Organoid workspace" design canvas, as editable Figma layers:

1. Workspace (outlining A1ROI1) with the C1 channel list
2. Start screen
3. New project, 1 Files
4. New project, 2 Channels
5. New project, 3 Measurement (M3, "start from the export")
6. New project, 4 Project

It also writes the Organoid design system they are built from:

- **Variables**: `Organoid colour` (Dark, Light, Colour-blind safe) and
  `Organoid size` (space, radius, size), named and described as in
  `tokens.json`, with the CSS variable as code syntax.
- **Styles**: `Organoid/…` text styles (the tokens.json type scale plus the
  sizes `components/bundle.css` uses) and the three shadows as effect styles.
- **Components**: icons, Kbd, Button, Icon button, Chip, Input, Checkbox,
  Radio, Choice, Step, Notice, Progress, Rail item, Rail group, Project row,
  Channel row (C1) and Dock button, with variants and properties. The
  screens use instances of them.

## Run it

1. Open the WSI Viewer Minimal Workspace file in the Figma desktop app.
2. Plugins › Development › Import plugin from manifest… and pick
   `manifest.json` in this folder.
3. Plugins › Development › Organoid settled screens.

Everything lands in one section, "Organoid · settled screens", on the page
that holds node `76:2364` (in another file, on the current page), to the
right of what is already there. Running it again replaces that section and
updates the variables and styles in place. If a run fails, it removes what
it added and says why.

Fonts: the app uses the system font, so the plugin uses SF Pro Text and
SF Mono when they are installed, else Inter and Roboto Mono (the closing
message says which). On a Starter plan a collection has one mode, so only the
Dark colours are written; the message notes it.

## Change it

Edit `plugin.js` (the builder), `tokens.json` (the design tokens, copied from
the canvas's design system), `stage-outlines.json` (the six outlines, their
numbers and the two include clicks) or `stage.jpg` (the image under them),
then run `node build.mjs` to regenerate `code.js`, the file Figma runs.
