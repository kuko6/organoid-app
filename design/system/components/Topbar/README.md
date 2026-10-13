Topbar is the workspace's header: back to projects, the project, the open image with previous/next, all of its fields, the panel toggles and the project actions.

**Markup:** `<header class="og-topbar">` with `og-pager`, `og-meta`, an `og-spacer`, `og-save error` only while saving fails, the panel toggles and buttons. Provide the image name and every field the project's file grouping defines (sample, treatment, patient, roi…).

- Fields show as the field name in `text-muted` and its value in `text`, in the order the grouping defines; never drop or rename them.
- Thresholds (chart-histogram icon, T) and Measurements (table icon, M) are `og-button quiet` toggles with `aria-pressed`; the one whose panel is open shows its icon and label in `accent-text`, with no background. Their keys go in the tooltips.
- Export is the primary action of the workspace.
- Saving is silent when it works. A failed save shows "Not saved: <reason>" in `danger` before the panel toggles until a save succeeds.
- Previous/next carry tooltips with their keys ([ and ]).
