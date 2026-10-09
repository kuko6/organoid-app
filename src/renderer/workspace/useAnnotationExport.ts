import { useCallback, useState } from 'react'
import { baseName, callCore, chooseFolder, errorText } from '../coreClient'
import { exportSummary, type ExportSummary } from './annotationExport'

/**
 * Exports the project's annotations for other tools into a new folder inside
 * one picked in a dialog (opening in the project folder): every image with
 * objects or marked done, or one image. The last outcome stays until the
 * next export.
 */
export function useAnnotationExport(projectDir: string) {
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(
    async (imageIds: string[] | null) => {
      const parent = await chooseFolder(
        imageIds ? "Export this image's annotations into" : 'Export annotations into',
        projectDir,
      )
      if (!parent) return
      setBusy(true)
      setError(null)
      setSummary(null)
      try {
        const result = await callCore('exportAnnotations', { projectDir, parent, imageIds })
        setSummary(exportSummary(result, baseName(result.folder)))
      } catch (cause) {
        setError(errorText(cause))
      } finally {
        setBusy(false)
      }
    },
    [projectDir],
  )

  return {
    exportAll: () => void run(null),
    exportImage: (imageId: string) => void run([imageId]),
    busy,
    summary,
    error,
  }
}
