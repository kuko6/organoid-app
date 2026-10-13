Threshold panel sets each measured channel's cutoff for the open image's scope value (a patient, or the whole project), one channel at a time, as in ImageJ's Threshold dialog.

**Markup:** `og-float og-panel` with an `og-panel-title` ("Thresholds for patient 1" and close); channel `Chip`s, each with its cutoff in `og-chip-value` (`selected` on the channel shown); `og-plot` holding the histogram SVG and `og-axis`; the Auto suggestions as chips with their values; the share sentence (`og-strong` numbers); the `og-cutoff` row (the channel's name and cutoff field, a Log chip, the highlight eye chip); and an `og-disclosure` "All thresholds" holding an `og-threshold-table` of fields per scope value (`current` on the open image's, `missing` on an empty one).

- The chips show every channel's cutoff at a glance; clicking one shows its histogram and field.
- The cutoff is set by clicking or dragging the histogram, by typing in the field, or by picking an Auto suggestion (Otsu, Triangle, from this image's histogram).
- Histogram: the whole image in `float-muted`, the objects as a line in the channel colour (the selected object's only, when one is selected), the cutoff line and the counted part in the highlight colour: the channel colour's complement, the same as the live highlight on the image. Linear, or log on request.
- The eye toggles the live highlight of pixels at or above the cutoff on the image.
- All thresholds lists every scope value's cutoffs, editable in place; the open image's row is in `float-accent`.
- Opens with T, or the Thresholds toggle in the top bar, top left of the stage; with Measurements open too, Thresholds sits above it.
