Image rail lists the project's images, grouped by a field (patient, plate), with progress, Outline all images, and whether each image is done.

**Markup:** `<nav class="og-rail">` with `og-rail-head` (progress text, `og-progress`, the `og-rail-outline-all` block, an `og-search` field to filter images by name, the Unfinished only checkbox, an `og-rail-group-by` row with a small `og-select`), `og-rail-group` headings with done/total, and `og-rail-list` of `og-rail-item` (`selected` on the open image) holding an `og-rail-status` button (`done` when finished), the name, an `og-rail-check` "!" while an outline waits to be checked, and an `og-rail-count` of objects.

- Two states only: done is a filled dot in `accent` (like the progress bar), not done a hollow ring in `text-muted`. Clicking the dot toggles it; its tooltip says which state it is.
- The count shows only when the image has objects.
- Like Finder's sidebar: group headings are small uppercase `caption` in `text-muted`.
- Filtering matches any part of the image name or its field values as you type ("ROI1", "A1"); groups with no match hide, and their done/total counts stay those of the whole group.
- ⌘F focuses the filter; Escape clears it.
- Group by (under the filter) picks the field the list is grouped by, or Nothing; it is saved with the project.

Outline all images, under the progress it adds to:
- A full-width `og-button` with the wand icon, `control-md` high. It outlines every image that is not done and has no objects, one at a time, so people only check and correct. It shows in every project that can outline, greyed out with the reason in its tooltip when no image is left, so people find it.
- While it runs the button reads "Stop outlining" ("Stopping…" once pressed); the outlines made so far stay.
- Under it, `og-rail-outline-status`: one sentence per line in `label` `text-muted` ("Outlining 4 of 12…", then "Outlined 11 of 12 images"), wrapping rather than cut; warning lines ("Marked ! to check: B1ROI3", "Nothing found in A1ROI4") in `warning`. The tooltip names the images.
- An outline it wasn't sure of marks its image with `og-rail-check`, a bold "!" in `warning` before the count, until the outline is changed or the image is marked done. Its tooltip says so. It means "look at this", not an error.
