// API exposed by electron/preload.ts.
type FolderDialogOptions = { defaultPath?: string; message?: string; buttonLabel?: string }

interface Window {
  organoid: {
    /**
     * Opens in `defaultPath` when given. macOS shows `message` above the
     * folders (not the title) and `buttonLabel` on the choose button.
     */
    chooseFolder(title: string, options?: FolderDialogOptions): Promise<string | null>
    /** An existing JSON file. */
    chooseFile(title: string): Promise<string | null>
    /** Where to write a JSON file; `defaultName` is the suggested file name. */
    chooseSaveFile(title: string, defaultName?: string): Promise<string | null>
    /** Shows the project folder in Finder. */
    revealProject(projectDir: string): Promise<void>
    /** Asks, then moves a project of the app's library to the Trash; false if cancelled or refused. */
    trashProject(projectDir: string, name: string): Promise<boolean>
    /** Called once if the core process stops (crashes); a reload starts a new one. */
    onCoreExited(listener: () => void): void
    /** Tells main the applied theme and window colour: the native window, title bar and next launch follow it. */
    reportAppearance(report: { theme: 'system' | 'dark' | 'light'; resolved: 'dark' | 'light'; background: string }): void
    /** Called when Settings… (⌘,) is chosen in the app menu; returns a function that stops listening. */
    onOpenSettings(listener: () => void): () => void
  }
}
