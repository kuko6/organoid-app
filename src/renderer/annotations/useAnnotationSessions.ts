import { useEffect, useMemo, useRef, useState } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import { callCore } from '../lib/coreClient'
import { AnnotationSessions } from './annotationSessions'

/**
 * The open project's annotation sessions, plus what the rest of the
 * workspace needs from saving: object counts per image name (for the rail)
 * and the images whose outlines aren't saved (by id, with the reason).
 */
export function useAnnotationSessions(
  projectDir: string,
  images: readonly GroupedImage[],
  initialCounts: Record<string, number>,
) {
  const [counts, setCounts] = useState(initialCounts)
  const [unsaved, setUnsaved] = useState<ReadonlyMap<string, string>>(() => new Map())

  // Sessions outlive renders; they report saves through this ref so they
  // always see the current image list.
  const onSaved = useRef<(imageId: string, count: number) => void>(() => {})
  onSaved.current = (imageId, count) => {
    const name = images.find((image) => image.id === imageId)?.name
    if (name) setCounts((current) => ({ ...current, [name]: count }))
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
        { onSaved: (imageId, count) => onSaved.current(imageId, count), onUnsaved: setUnsaved },
      ),
    [projectDir],
  )
  useEffect(() => () => sessions.close(), [sessions])

  return { sessions, counts, unsaved }
}
