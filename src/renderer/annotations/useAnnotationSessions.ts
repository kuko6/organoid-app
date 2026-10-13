import { useMemo, useRef, useState } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import { callCore } from '../lib/coreClient'
import { AnnotationSessions, type SaveResult } from './annotationSessions'

/**
 * The open project's annotation sessions, plus what the rest of the
 * workspace needs from saving: object counts per image name (for the rail)
 * and the latest save error.
 */
export function useAnnotationSessions(
  projectDir: string,
  images: readonly GroupedImage[],
  initialCounts: Record<string, number>,
) {
  const [counts, setCounts] = useState(initialCounts)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Sessions outlive renders; they report saves through this ref so they
  // always see the current image list.
  const onSaved = useRef<(result: SaveResult) => void>(() => {})
  onSaved.current = ({ imageId, count, error }) => {
    setSaveError(error)
    const name = images.find((image) => image.id === imageId)?.name
    if (name && !error) setCounts((current) => ({ ...current, [name]: count }))
  }

  const sessions = useMemo(
    () =>
      new AnnotationSessions(
        {
          load: (imageId) => callCore('loadAnnotations', { projectDir, imageId }),
          save: async (imageId, objects) => {
            await callCore('saveAnnotations', { projectDir, imageId, objects })
          },
        },
        (result) => onSaved.current(result),
      ),
    [projectDir],
  )

  return { sessions, counts, saveError }
}
