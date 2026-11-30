Topbar is the workspace's header: back to projects, the project, the open image with previous/next, all of its fields, what isn't saved or was exported, the panel toggles, the project actions and the app's Settings.

**Markup:** `<header class="og-topbar">` with a quiet `og-topbar-back` button, `og-pager`, `og-meta`, an `og-spacer`, `og-topbar-status` messages, the panel toggles, Project settings…, Export… and a quiet icon-only gear. Provide the image name and every field the project's file grouping defines (sample, treatment, patient, roi…).

- Fields show as the field name in `text-muted` and its value in `text`, in the order the grouping defines; never drop or rename them.
- Thresholds (chart-histogram icon, T) and Measurements (table icon, M) are `og-button quiet` toggles with `aria-pressed`; the one whose panel is open shows its icon and label in `accent-text`, with no background. Their keys go in the tooltips.
- Thresholds is left out when the project measures no channel (nothing to threshold).
- Projects (back) hangs into the bar's padding so its chevron lines up with the rail's content edge below it.
- "Project settings…" opens the project's settings; Export… is the primary action of the workspace; the gear at the far right opens the app's Settings (⌘,), where the start screen has its gear, so it doesn't move when a project opens.
- Saving is silent when it works. Anything not saved shows "Not saved: <what>" in `danger` with a triangle, before the panel toggles, until it is saved; the tooltip says the app keeps trying and that quitting now loses those changes.
- After an export, what was written shows in `label` `text-muted` ("Exported 48 images (112 objects) to export-2026-11-18-1042"); what it left out follows with a triangle in `warning`, as counts only ("3 images not marked done"). The tooltip names every image behind them. Each message is its own `og-topbar-status-text`, ending in an ellipsis when the bar is short, and what was exported gives way before the warnings.
- Previous/next carry tooltips with their keys ([ and ]).
