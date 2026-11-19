Annotation styles: how outlines, handles, clicks and the brush are drawn on the image.

**Tokens:** kept outlines `outline` at 90% (selected: 100%, wider, with `handle` / `handle-ring` vertices); the outline being made `draft`, dashed; include clicks `prompt-include`, exclude clicks `prompt-exclude`, both plain dots with a `prompt-ring`.

- `outline` is the designed default. The person picks the outline colour in Settings: Same as accent (in the accent's Dark shade, since the stage is black in every theme), Automatic (per image, the palette colour farthest from every shade the channels on show can make), or a palette colour. The Auto-outline box (dashed) and the selected object's number take the same colour.
- Outline style, also the person's: Line (the edge only) or Filled, which tints the inside at 18% (selected 30%) so small or faint objects are easier to find.
- Outline colours never match a default channel colour, so they stay visible on every channel.
- Freehand may take several strokes: while it is paused, a thin dashed line in `draft` shows the edge that would close it.
- The brush is a ring the size of its width on the image: light (`on-stage`) on a dark casing, so it shows on any image; solid where a drag adds to an outline, dashed where it takes away.
- Hiding the outlines (H) hides the kept ones; the draft, the clicks and the selected object still show.
- Clicks carry no labels or marks by default: the colour and the dark ring are enough. In colour-blind mode (pick the Colour-blind safe theme above to see it) they turn white and orange and gain + and − marks.
