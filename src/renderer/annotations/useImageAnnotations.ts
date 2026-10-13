import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { errorText } from '../lib/coreClient'
import type { AnnotationDocument } from './annotationDocument'
import type { AnnotationSessions } from './annotationSessions'

type Loaded = { imageId: string; document: AnnotationDocument }

/**
 * The annotation document of the image with `imageId`, and its live state.
 * `imageId` in the result says which image the document belongs to, so the
 * workspace can avoid drawing one image's outlines over another while the
 * next image loads.
 */
export function useImageAnnotations(sessions: AnnotationSessions, imageId: string | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoaded(null)
    setError(null)
    if (!imageId) return
    let current = true
    sessions.open(imageId).then(
      (document) => current && setLoaded({ imageId, document }),
      (cause: unknown) => current && setError(errorText(cause)),
    )
    return () => {
      current = false
    }
  }, [sessions, imageId])

  const document = loaded?.document ?? null
  const subscribe = useCallback((listener: () => void) => document?.subscribe(listener) ?? (() => {}), [document])
  const state = useSyncExternalStore(subscribe, () => document?.getSnapshot() ?? null)

  return { imageId: loaded?.imageId ?? null, document, state, error }
}
