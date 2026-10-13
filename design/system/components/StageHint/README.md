Stage hint is one sentence above the image telling the user the next step of the current tool.

**Markup:** `og-float og-hint` positioned top centre of the stage, with `<strong>` for the mouse buttons and `Kbd` for keys.

- One hint at a time; it changes with the tool and the state. For Auto-outline:
  - no clicks yet: "**Left click** to include, **Right click** to exclude"
  - clicks placed: "Press <kbd>S</kbd> to outline the object"
  - outline ready: "Press <kbd>C</kbd> to keep the outline"
- Name the mouse button or the key, never the tool's technical name.
- Never block the image: it does not take pointer events.
- Turn hints off once a user has completed a few images, or let them hide it.
