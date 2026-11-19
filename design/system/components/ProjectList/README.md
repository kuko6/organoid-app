Project list is the start screen: the app name, the two ways in, and the projects with their progress.

**Markup:** the `display` and `heading` text styles, two `large` buttons, and `og-projects` of `og-project` rows with `og-project-name`, `og-project-path` and `og-project-progress`.

- "New project…" is the primary action (the wizard asks for the image folder first); "Open project…" the secondary.
- "Projects" lists recent projects, then the app's other saved projects. Each shows its images' folder (below the home folder as `~/…`), done/total and a progress bar, so people see where they left off. The count follows images marked done as they work, not only when the project is opened; a project never opened since it was listed shows no progress.
- The row's button shows on the row under the pointer. Projects the app keeps (its library) have a trash can, "Move to Trash… (your image files stay)", that asks before it moves them; other projects have an × that only forgets the row, "Remove from the list (the project stays on disk)".
- A project that can't be found says so in `warning` in place of its folder ("Can't be found: moved, deleted, or on a drive that isn't connected"), can't be opened, and can only be removed from the list.
- A gear at the top right opens the app Settings (⌘,).
