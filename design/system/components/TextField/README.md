Text field and select: a labelled input with an optional hint or error below.

**Markup:** `<label class="og-field">` holding `og-field-label`, an `og-input` (add `mono` for patterns and paths, `invalid` on error) or an `og-select`, and `og-field-hint` or `og-field-error`.

- A select is never a native `<select>`: macOS draws its menu in system colours, and options can't hold a swatch. It is an `og-select` button (an optional swatch, the chosen option in `og-select-value`, a chevron-down in `text-muted`) that opens an `og-menu` under it, at least as wide, above it when there is no room. The field's edge turns `accent` while its menu is open.
- Every menu is the same `og-menu`: `og-menu-item` rows with an optional swatch or icon, the label, a key and a column for the check mark, `og-menu-sep` between groups. Arrow keys move, typing jumps to a row, Tab and Esc close it. In the window's colours in dialogs, the wizard and the rail; on the stage it takes the `float-*` colours (`og-float og-menu`).

- Labels say what the value is, hints say what it does to the result, in the lab's words.
- Errors say what is wrong and how to fix it: "The pattern is not finished: a bracket is still open."
- Units go in the hint or after the field, never only in the placeholder.
