Stage hint is one sentence above the image telling the user the next step of the current tool.

**Markup:** `og-float og-hint` positioned top centre of the stage, with `<strong>` for the mouse buttons and `Kbd` for keys.

- Only Auto-outline has hints; the other tools explain themselves in their tooltips. One hint at a time, changing with the state:
  - no clicks yet: "**Left click** to include, **Right click** to exclude"
  - clicks placed: "Press <kbd>S</kbd> to outline the object" (only when the project outlines on S; a project that outlines after every click skips it)
  - outline ready: "Press <kbd>C</kbd> to keep the outline"
- Name the mouse button or the key, never the tool's technical name.
- Never block the image: it does not take pointer events.
- People turn hints off in Settings (⌘,) → Hints on the image. Problems and "Loading…" still show in the same place: they are not hints.
- The mouse buttons are written as keys (`Kbd`), like the keyboard keys.
