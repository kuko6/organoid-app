import { useCallback, useState } from 'react'
import { baseName, callCore, chooseFolder, errorText } from '../lib/coreClient'
import { exportSummary, type ExportSummary } from './exportSummary'

/**
 * Exports annotations and measurement tables into a new folder inside one
 * picked in a dialog: every image with objects or marked done, or one
 * image. The dialog opens in the data folder (`openIn`), not the project
 * folder, which is usually hidden in the app's library. The last outcome
 * stays until the next export.
 */
export function useProjectExport(projectDir: string, openIn: string | null) {
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(
    async (imageIds: string[] | null) => {
      const parent = await chooseFolder(
        imageIds ? 'Export this image into' : 'Export the project into',
        openIn ? { defaultPath: openIn } : undefined,
      )
      if (!parent) return
      setBusy(true)
      setError(null)
      setSummary(null)
      try {
        const result = await callCore('exportProject', { projectDir, parent, imageIds })
        setSummary(exportSummary(result, baseName(result.folder)))
      } catch (cause) {
        setError(errorText(cause))
      } finally {
        setBusy(false)
      }
    },
    [projectDir, openIn],
  )

  return {
    exportAll: () => void run(null),
    exportImage: (imageId: string) => void run([imageId]),
    busy,
    summary,
    error,
  }
}
