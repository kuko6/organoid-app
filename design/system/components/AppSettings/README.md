App settings is the app-wide Settings dialog (not a project's): theme, accent colour, how outlines are drawn, and hints on the image.

**Markup:** `og-dialog` with `og-settings-row`s, each a label and hint on the left (`og-field-label`, `og-field-hint`) and its control on the right: an `og-segmented` radio group for the theme, `og-select` colour fields (a swatch and the colour's name) for the accent and the outline colour, an `og-segmented` group for the outline style, an `og-switch` for the hints. The footer says changes apply right away and has one Done button.

- Opens with ⌘, from the app menu (the Mac convention), from the gear on the start screen and from the gear at the right of the workspace's top bar.
- Settings apply as soon as they change; there is no Cancel.
- Theme: System follows macOS; the image area stays dark whatever is chosen.
- Accent colour: a hue from its palette. Each theme makes it as light or dark as it needs to stay readable, so the swatches show it as this theme draws it.
- Outline colour: kept outlines, the Auto-outline box and the selected object's number. Its menu starts with Same as accent (the default) and Automatic (its swatch four of the palette's colours in quarters: per image, the colour that stands out most from the channels on show), then a separator and the palette, drawn as they show on the black stage.
- Outline style: Line or Filled (a light tint inside each object, so small or faint ones are easier to find). The outline being made is always a dashed line.
- Hints on the image (on by default) shows or hides the `StageHint`.
- Colour-blind friendly colours (an `og-switch`: white + and orange − clicks) is hidden for now, until colour-blind channel colours are designed; the Colour-blind safe theme stays.
- The colour menus sit at the right of their rows, so they open leftwards.
- The app remembers the theme for the window itself, so it opens in it without a flash of the other one.
- Keep it to settings that belong to the person, not the project (the brush size is one, chosen in the dock); project choices stay in Project settings.
