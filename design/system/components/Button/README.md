Button runs an action; `primary` marks the one main action of a screen or dialog.

**Markup:** `<button class="og-button">`, plus `primary`, `quiet`, `large`, `small` or `icon-only`. Provide the label (a verb, sentence case, "…" when a dialog follows) and, for `icon-only`, a `title` with the shortcut.

- One `primary` per screen or dialog: Create project, Save and reopen, Export…
- `quiet` for Cancel, Back to projects, and actions inside dense panels.
- `large` only for the start screen's two actions.
- Disabled buttons keep their label and explain why in the tooltip.
- Don't use `accent` text on a default button to mean "on"; use a `Chip` or a selected `Steps` item.
