Measurements panel lists the open image's organoids and their scores, like ImageJ's Results table.

**Markup:** `og-float og-panel` with an `og-panel-title` (Measurements and the image name, close), a `Table` with one row per object (`selected` on the selected one), a Mean row in `tfoot`, and a note when a threshold is missing.

- Opens with M, or the Measurements toggle in the top bar, and can stay open while outlining; when the Threshold panel is open too, Measurements sits below it in the left column.
- Rows number objects as the export does; the same number is drawn beside each outline on the image. Selecting a row selects the outline, and the reverse.
- A score without a threshold shows "–" (`og-missing`), and a line under the table names the missing threshold with Set threshold…, which opens the Threshold panel on that channel.
- One measurement at a time, chosen above the table when the project has several; Area (px) is always the first column. When the measurement shown is the area itself, the table has only that column (every channel has the same area).
- No copy button: the export writes the same numbers to measurements.csv and .xlsx.
