import { useEffect, useMemo, useRef, useState } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import type { AnnotationObject } from '../../core/annotations/types'
import { callCore } from '../lib/coreClient'
import { AnnotationSessions } from './annotationSessions'

/**
 * The open project's annotation sessions, plus what the rest of the
 * workspace needs from saving: for the rail, object counts per image name and
 * the names of images with an outline Outline all images wasn't sure of; and
 * the images whose outlines aren't saved (by id, with the reason).
 */
export function useAnnotationSessions(
  projectDir: string,
  images: readonly GroupedImage[],
  initial: { counts: Record<string, number>; doubtful: readonly string[] },
) {
  const [counts, setCounts] = useState(initial.counts)
  const [doubtful, setDoubtful] = useState<ReadonlySet<string>>(() => new Set(initial.doubtful))
  const [unsaved, setUnsaved] = useState<ReadonlyMap<string, string>>(() => new Map())

  // Sessions outlive renders; they report saves through this ref so they
  // always see the current image list.
  const onSaved = useRef<(imageId: string, objects: readonly AnnotationObject[]) => void>(() => {})
  onSaved.current = (imageId, objects) => {
    const name = images.find((image) => image.id === imageId)?.name
    if (!name) return
    setCounts((current) => ({ ...current, [name]: objects.length }))
    const unsure = objects.some((object) => object.doubtful)
    setDoubtful((current) => {
      if (current.has(name) === unsure) return current
      const next = new Set(current)
      if (unsure) next.add(name)
      else next.delete(name)
      return next
    })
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
        { onSaved: (imageId, objects) => onSaved.current(imageId, objects), onUnsaved: setUnsaved },
      ),
    [projectDir],
  )
  useEffect(() => () => sessions.close(), [sessions])

  return { sessions, counts, doubtful, unsaved }
}
