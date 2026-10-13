Text field and select: a labelled input with an optional hint or error below.

**Markup:** `<label class="og-field">` holding `og-field-label`, an `og-input` (`<input>` or `<select>`; add `mono` for patterns and paths, `invalid` on error) and `og-field-hint` or `og-field-error`.

- Labels say what the value is, hints say what it does to the result, in the lab's words.
- Errors say what is wrong and how to fix it: "The pattern is not finished: a bracket is still open."
- Units go in the hint or after the field, never only in the placeholder.
