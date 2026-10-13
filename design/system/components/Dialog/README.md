Dialog holds settings and confirmations over the workspace.

**Markup:** `og-dialog` with `og-dialog-header` (`og-dialog-title`), optional `Steps`, `og-dialog-body` and `og-dialog-footer` (Cancel `quiet`, then the `primary` action on the right).

- The primary button says what will happen: "Save and reopen", not "OK".
- Explain consequences in a `Notice` inside the body before the user confirms.
- Escape cancels; ⌘↵ confirms.
