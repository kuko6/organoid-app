Channel list shows and hides the image's channels; clicking a channel opens its colour and contrast in a panel beside the list.

**Markup:** an `og-channels-anchor` (positioned on the stage) holding the `og-float og-channels` list and, while a channel is being edited, its `og-float og-channel-editor`. The list's `og-channel` rows: an `og-check` checkbox (`on` when shown), `og-channel-name`, its number `Kbd` and an `og-channel-swatch`; `hidden` on a hidden channel, `open` on the one being edited.

- The list is only as wide as its rows. Names, keys and swatches form columns (a subgrid), so every key sits just after the longest name and the swatches line up.
- The editor opens to the left of the list, `space-3` away, its top level with the list's top. The list never moves or grows when a channel opens.

The editor, top to bottom:
- **Title:** the channel's name (`og-channel-editor-title`) and a close button (Esc).
- **Colour:** an `og-color-button` dropdown showing the current colour as a swatch and a name. Its `og-color-menu` drops down below it: the channel colours by name (Blue, Green, Red, Magenta, Grey) with a check on the current one, then "Custom colour…" for the system colour picker. Auto and Reset (`og-text-button`) sit on the right of the same line.
- **Contrast:** the channel's pixel values (512 bins) as one area in its own colour, dimmed outside the window; linear, with a Log chip for faint tails. The window's two edges are the handles (`og-ch-handle`, `role="slider"`): 1.5 px lines you drag anywhere along their height, with a 12 px grab area. A handle turns accent on hover and keyboard focus (its width stays); arrow keys move it.
- **Low and High fields**, which follow the handles (and the reverse), and one line saying the window applies to every image.

- The checkbox or the name shows or hides the channel; the colour square opens or closes the editor. One editor open at a time.
- Rows are 30 px high with names in `label` (12 px).
- Number keys toggle channels; Shift+number shows only that one.
- Auto fits the window to this image; Reset shows the whole range of the pixel type.
- Rows carry only the name, key and colour: no roles or other labels.

The outlines' row:
- Under the channels, after an `og-channel-sep` hairline, one more row shows or hides the outlines (H): they are drawn over the image like another layer, so they are switched off in the same place. A selected object, the outline being made and the clicks always show.
- Its square (`og-outline-sample`, on the stage's black) shows how outlines are drawn: a small square outline in the outline colour, tinted inside when the style is Filled. It opens nothing: the colour and style are the person's, in Settings (⌘,).
- Hiding outlines is never saved; reopening a project shows them.
