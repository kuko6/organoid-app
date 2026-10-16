App settings is the app-wide Settings dialog (not a project's): theme, hints on the image and colour-blind friendly colours.

**Markup:** `og-dialog` with `og-settings-row`s, each a label and hint on the left (`og-field-label`, `og-field-hint`) and its control on the right: an `og-segmented` radio group for the theme, an `og-switch` for the hints, an `og-switch` (`role="switch"`, `aria-checked`) for colour-blind mode, with an `og-click-compare` sample of the clicks off and on. The footer says changes apply right away and has one Done button.

- Opens with ⌘, from the app menu (the Mac convention) and from the gear on the start screen.
- Settings apply as soon as they change; there is no Cancel.
- Theme: System follows macOS; the image area stays dark whatever is chosen.
- Hints on the image (on by default) shows or hides the `StageHint`.
- The app remembers the theme for the window itself, so it opens in it without a flash of the other one.
- Colour-blind mode applies the Colour-blind safe theme's stage colours and turns on the + and − marks on clicks.
- Keep it to settings that belong to the person, not the project; project choices stay in Project settings.
