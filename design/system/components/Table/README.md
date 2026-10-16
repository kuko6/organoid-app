Table shows measurements and settings lists: one row per object or image.

**Markup:** `og-table-wrap` around `<table class="og-table">`; `num` on numeric cells and their headers; `selected` on the row matching the selected object.

- Numbers align right with tabular figures; headers carry units.
- Clicking a row selects that object on the image (and the reverse).
- Inside the threshold and results panels the table takes the floating colours automatically.
- A table that previews an export (the wizard's "What you'll get") uses the export's column names in its order, with example values. Its headers are buttons: a click opens an `og-popover` to rename, move or remove the column, and a drag moves it (an accent line shows where it lands). It scrolls sideways when the columns don't fit.
- Settings tables in the wizard have 36 px rows; tables in floating panels stay compact.
