Image rail lists the project's images, grouped by a field (patient, plate), with progress and whether each image is done.

**Markup:** `<nav class="og-rail">` with `og-rail-head` (progress text, `og-progress`, an `og-search` field to filter images by name, the Unfinished only checkbox), `og-rail-group` headings with done/total, and `og-rail-list` of `og-rail-item` (`selected` on the open image) holding an `og-rail-status` button (`done` when finished), the name and an `og-rail-count` of objects.

- Two states only: done is a filled dot in `success`, not done a hollow ring in `text-muted`. Clicking the dot toggles it; its tooltip says which state it is.
- The count shows only when the image has objects.
- Like Finder's sidebar: group headings are small uppercase `caption` in `text-muted`.
- Filtering matches any part of the image name or its field values as you type ("ROI1", "A1"); groups with no match hide, and their done/total counts stay those of the whole group.
- ⌘F focuses the filter; Escape clears it.
