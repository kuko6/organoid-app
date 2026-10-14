// API exposed by electron/preload.ts.
interface Window {
  organoid: {
    /** Opens in `defaultPath` when given. */
    chooseFolder(title: string, defaultPath?: string): Promise<string | null>
    /** An existing JSON file. */
    chooseFile(title: string): Promise<string | null>
    /** Where to write a JSON file; `defaultName` is the suggested file name. */
    chooseSaveFile(title: string, defaultName?: string): Promise<string | null>
    /** Called once if the core process stops (crashes); a reload starts a new one. */
    onCoreExited(listener: () => void): void
    /** Called when Settings… (⌘,) is chosen in the app menu; returns a function that stops listening. */
    onOpenSettings(listener: () => void): () => void
  }
}
