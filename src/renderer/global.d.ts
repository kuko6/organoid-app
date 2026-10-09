// API exposed by electron/preload.ts.
interface Window {
  organoid: {
    /** Opens in `defaultPath` when given. */
    chooseFolder(title: string, defaultPath?: string): Promise<string | null>
  }
}
