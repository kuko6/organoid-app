PlateLayout shows what each well of a plate holds, one field at a time, in the Samples step of the wizard and the settings dialog.

**Markup:** `og-plate` holding a first `og-plate-row heads` of column numbers, then one `og-plate-row` per plate row: an `og-plate-head` (the row letter) and an `og-well` button per well. A well with a value is `valued`, its background `var(--value-n)` and its value's name inside; `out` is a left-out well (hatched); a well with no image is `disabled`. Headers and wells are real buttons, so the keyboard reaches them.

- The fields (cell line, treatment, patient) are listed beside the plate; one is shown at a time. Its values are `Chip`s above the plate, each with an `og-swatch` in its value colour and the number of wells that have it; the selected chip is what a click paints. Leave out is the last chip, with a hatched `og-swatch out`.
- Click or drag across wells to give them the selected value. A row letter or column number fills the whole row or column. ⌘V pastes a plate map copied from Excel into the field shown.
- Colours: `value-1` … `value-6` in the order the values are listed, then again from `value-1`. The value's name is always written in the well, so colour is never the only cue; a name that doesn't fit ends in "…" and the well's tooltip has it whole.
- Under the plate, one line per field says how many wells have each value, and one says what happens to left-out wells. Two checkboxes decide that: still measure them, and include them in summary sheets.
- Images that aren't wells of a plate get a `Table` instead: one row per sample, a column per field, and a Leave out checkbox per row.
