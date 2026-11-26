Outliner (formerly Organoid; this design system keeps the name) is a desktop tool for biologists who outline organoids, spheroids and other objects in multichannel microscopy images and measure them. People use it for hours at a time, image after image, and most of them are not software people. Every rule below serves three goals: **the image comes first**, **the next step is always obvious**, and **nothing is surprising to someone who has used Fiji, QuPath, napari or ZEN on a Mac**.

## Principles

1. **Image first.** The stage (`stage`) is black in every theme and fills everything the chrome does not need. Chrome is neutral grey; the only saturated colours on screen belong to the image: channels and outlines.
2. **One accent means "here".** `accent` marks the current tool, step, tab, selected chip and the focus ring, fills the one primary button per screen, and shows progress (progress bars, the done dot of an image). Never use it for decoration. People may pick their own accent hue in Settings: each theme lightens or darkens it until it meets the contrast the tokens are designed to, and it replaces the `accent` tokens; the default leaves them as designed.
3. **Words, not just icons.** Every dock button and every action carries a label. Icon-only buttons are allowed only for previous/next, close, show/hide and undo/redo, and each has a tooltip.
4. **Show the shortcut where the action is.** This is repetitive work; shortcuts are how people get fast. Put a `Kbd` beside each dock and channel label, and end every tooltip with the key in parentheses: "Next image (])".
5. **Say the next step.** One dock button at a time may be the suggested next step (`.next`, filled with `float-accent`), and a `StageHint` says in a sentence what to do. A first-time user should be able to finish an image by reading the screen.
6. **Familiar layout.** Image list on the left like Finder's sidebar (with the actions on the whole list, such as Outline all images, at its top), tools in a dock along the bottom of the image like Preview's markup bar, channels on the right like napari's layer list and ZEN's channel panel, settings in a dialog with steps.

## Voice and copy

- Write for a biologist at the bench: what an option does to their numbers, not how it is computed. "The same conversion for every image, so values compare across images", not "global min/max normalisation".
- Sentence case everywhere: buttons, headings, menu items. "New project from folder…", not "New Project From Folder".
- Buttons start with a verb or name the thing they open. End a label with "…" when a dialog or file picker follows: "Open project…", "Export…".
- Tooltips: what happens, then the key. "Mark this image done and open the next unfinished one (N)".
- Disabled controls explain themselves in their tooltip: "Nothing to commit: draw an outline first".
- Reassure about data: "Remove from the list (the project stays on disk)".
- British spelling, as in the app: colour, normalise, grey.
- Use the lab's words: *image*, *channel*, *object* or *outline*, *threshold* or *cutoff*, *score*, *patient*. Avoid *polygon*, *mask*, *prompt*, *commit*, *inference* in labels (they may appear in tooltips and settings for experts).
- No emoji. Numbers carry units: "1.5 px", "18 420 px".

## Colour

- Two themes: **Dark** (default, the workspace) and **Light** (for people who prefer it), chosen in Settings (⌘,) as System, Dark or Light. Both change the chrome (`window`, `surface`, `surface-raised`, `surface-sunken`, `text`, `text-muted`, `hairline`, `border-control`, `accent`) and the panels floating on the stage (`float-*`); the stage itself stays black.
- Everything floating on the stage (dock, channel list, threshold and measurements panels, menus, hints) uses the `float-*` tokens: dark glass in Dark, white glass in Light. Fields on them sink into `float-field`.
- Whatever shows image values inside a panel (the threshold histogram, the contrast plot) stays as black as the image in every theme: draw on it with `on-stage`, `on-stage-muted` and `stage-hairline`, which never change with the theme.
- Layering in the chrome: `window` → `surface` (rail, top bar, cards) → `surface-raised` (dialogs, menus). Fields sink into `surface-sunken`.
- Text: `text` for anything someone must read, `text-muted` for paths, counts and hints, `text-disabled` only on disabled controls. All three read at 4.5:1 on every chrome ground in both themes (disabled excepted).
- Status uses `warning` (missing channel, missing threshold, an outline to check, an export that left something out) and `danger` (not saved, invalid). Each comes with a shape, an icon or a word: a triangle, the rail's "!", "Not saved". Done is progress, not a warning: the filled dot of a done image and every progress bar are in `accent`. `success` stays for steps and notices that are finished (a wizard step's tick, a success `Notice`).
- **Channel colours** (`channel-nuclei`, `channel-green`, `channel-red`, `channel-far-red`, `channel-brightfield`) are the defaults for new channels and appear only where a channel is meant: its swatch, its histogram, its pixels. Never reuse them for UI state.
- **Sample value colours** (`value-1` … `value-6`) tint the wells of the plate layout in the Samples step and the swatches of their values, one per value in the order they are listed. They are muted, so a plate never competes with the image, and the value's name is always written in the well, so colour is never the only cue. Text on them is `text`. Left-out wells are hatched in `hairline`, not coloured.
- **Annotation colours** on the image: kept outlines in `outline`, the outline being made in `draft` (dashed), handles `handle` with a `handle-ring`. Clicks for the automatic outline are plain dots, `prompt-include` inside the object and `prompt-exclude` outside it, both ringed with `prompt-ring`.
- The outline colour is the person's (Settings): Same as accent (the default, in its Dark shade since the stage is black in every theme), Automatic (per image, the palette colour that stands out most from the channels on show), or a colour of its palette. It also draws the Auto-outline box and the selected object's number. The outline style is Line or Filled (a light tint inside, for small or faint objects); the outline being made is always dashed.
- Hiding the outlines (H, the Outlines row under the channels) is a look at the image under them: the draft, the clicks and the selected object still show.
- **Colour-blind mode** is the **Colour-blind safe** theme (its Settings switch is hidden in the app for now, until colour-blind channel colours are designed): it combines with Dark or Light and changes only the image area. Include clicks turn white with a + mark, exclude clicks deep orange with a − mark (3.6:1 apart in lightness). Channel colours stay as they are for now: colour-blind channel defaults are still to be designed.

## Type

- The system font (San Francisco on macOS, Segoe UI on Windows) through `--font-sans`: it is what every Mac app uses, so the app feels native. No bundled font files.
- `body` (13 px) is the default, as in macOS apps. `label` (12 px) for dock and channel labels, chips and field labels. `caption` (11 px) is the floor: histogram axes and the uppercase rail group headings.
- `display` once, on the start screen. `title` for dialogs and the wizard, `heading` for sections.
- Paths, file patterns and raw values in `numeric` (`--font-mono`). Columns of numbers use tabular figures and align right.

## Layout and spacing

- The workspace: `Topbar` (`topbar-height`) across the top, `ImageRail` (`rail-width`) on the left, the stage filling the rest. On the stage: the `Dock` centred at the bottom, the `ChannelList` centred on the right edge, the `ThresholdPanel` (T) and `MeasurementsPanel` (M) (`panel-width`) top left, Thresholds above Measurements when both are open, `StageHint` top centre. Floating things sit `space-3` from the stage edge.
- Spacing on a 4 px step: `space-1` inside controls, `space-2` between controls, `space-3` / `space-4` inside panels and cards, `space-5` screen padding, `space-6` between major form sections.
- Controls are `control-md` high; the start screen's two actions `control-lg`; chips `control-sm`; dock and channel buttons `dock-button`.
- Forms read top to bottom in one column on narrow screens and at most three columns (`Choice` groups) on wide ones; max width about 920 px.

## Shape and depth

- Corners: `radius-sm` on small controls and rows, `radius-md` on buttons, `radius-lg` on anything floating, dialogs, cards and tables, `radius-full` on chips, hints and progress bars.
- Chrome is flat: regions are separated by `hairline`, not shadows. Only floating things cast one: `shadow-float` on the stage, `shadow-menu` for menus, `shadow-dialog` for dialogs. Floating panels also blur what is behind them.

## Motion

Floating panels rise 4 px and fade in over 120 ms; hover colours change over 110 ms. Nothing else moves. With reduced motion turned on, nothing animates.

## Iconography

- Tabler Icons, outline style, the set the app already uses (`@tabler/icons-react`). 18-19 px in the dock at stroke 1.6, 14 px inline at stroke 1.8, always `currentColor`.
- The icons the app ships are in the Icons group. For new places use Tabler too, never a second set: `alert-triangle` for a problem, `folder-plus` and `folder-open` on the start screen, `x` to close (or to forget a row), `trash` to move something to the Trash, `settings` for the app's Settings.
- An icon never stands alone as the only carrier of meaning: pair it with a label, a word or a tooltip.

## Accessibility

- Focus ring: 2 px solid `accent`, offset 2 px (inset on fields). It reads at 3:1 or more on every surface in both themes.
- Control edges use `border-control` (3:1); `hairline` is only for dividers.
- Done and not done in the rail differ by shape (filled dot, hollow ring), not only colour; an outline to check adds a "!". Include and exclude clicks differ by colour alone (green, red) by default; colour-blind mode switches them to white + and orange −. The brush's ring is dashed while it takes away, solid while it adds, so the two never differ by colour alone. Elsewhere, red and green channel defaults are never the only way to tell two things apart.
- Every action is reachable from the keyboard, and shortcuts are bound by physical key so they work on any layout.
