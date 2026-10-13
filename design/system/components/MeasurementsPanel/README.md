Measurements panel lists the open image's organoids and their scores, like ImageJ's Results table.

**Markup:** `og-float og-panel` with an `og-panel-title` (Measurements and the image name, a Copy text button, close), a `Table` with one row per object (`selected` on the selected one), a Mean row in `tfoot`, and a note when a threshold is missing.

- Opens with M, or the Measurements toggle in the top bar, and can stay open while outlining; when the Threshold panel is open too, Measurements sits below it in the left column.
- Rows number objects as the export does; the same number is drawn beside each outline on the image. Selecting a row selects the outline, and the reverse.
- A score without a threshold shows "–" (`og-missing`), and a line under the table names the missing threshold with Set threshold…, which opens the Threshold panel on that channel.
- Copy puts the table on the clipboard as tab-separated text that pastes into Excel.
