Dock is the tool bar floating at the bottom of the image: tools, then the steps to outline, keep and move on.

**Markup:** `og-float og-dock` of `og-dock-button` (icon, label, `Kbd`), `og-dock-sep` between groups; `selected` with `aria-pressed` on the current tool; `next` on the one suggested next step; `disabled` when an action can't run yet.

- Order: Select, Auto-outline (with its channel), the drawing tool, the Brush (with its size), then actions (Outline, Keep), then Done.
- Auto-outline and the channel it looks at share one highlighted button: `og-dock-split` holding the tool, an `og-dock-split-sep` and an `og-dock-channel` button (the channel's swatch, its name, chevron-up) that opens a menu of the image's channels above the dock. Only Auto-outline uses a channel, so the choice lives on it and disappears with it.
- The Brush (B) reshapes an outline, kept or being made, as QuPath's brush does: a drag that starts inside an outline pushes its edge out, one that starts outside pushes the nearest edge in. It never starts or erases an outline. Its size sits in the same split button as Auto-outline's channel does: an `og-dock-brush-size` button (the size's ring, its width in image px, chevron-up) that opens a menu of the sizes, each with its ring, above the dock; it shows only while the Brush is the tool. ⇧[ and ⇧] change the size ([ and ] step through images), and the tooltip says so. The size is the person's, kept with their Settings, not the project's.
- Freehand and Polygon are one button that shows the drawing tool in use: its icon, name and key, plus a chevron-up that opens a menu of both with their keys. F and P still pick a tool directly without the menu.
- Undo and redo float just above Done, exactly its width and height: an `og-dock-anchor` around Done holding an `og-float og-dock-over` with the two icon buttons and an `og-dock-over-sep` between them. Their tooltips carry the keys (⌘Z, ⇧⌘Z); redo is disabled when there is nothing to redo.
- Outline is there when the project outlines on S (Project settings → Channels → Outline the object: "When you press Outline"), whatever the tool, so the dock doesn't change shape between tools. With "After every click" it is left out.
- A split button (Auto-outline and its channel, the drawing tool and its chevron, the Brush and its size) is one highlighted shape when selected. Its menus keep a column for the check mark on every row, so the keys line up.
- Exactly one `next` at a time, or none: Outline once clicks are placed, Keep once an outline exists, Done once the image has objects and no draft.
- Labels in the lab's words; the technical name goes in the tooltip.
- The dock never takes focus after a click, so keys keep reaching the shortcuts.
