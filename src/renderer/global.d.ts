// API exposed by electron/preload.ts.
interface Window {
  organoid: {
    chooseFolder(title: string): Promise<string | null>
  }
}
