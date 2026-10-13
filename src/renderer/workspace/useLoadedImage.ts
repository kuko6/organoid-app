import { useEffect, useState } from 'react'
import type { LoadedImage } from '../../core/images/types'
import { errorText } from '../lib/coreClient'
import type { CachedLoader } from '../../core/util/promiseCache'

/**
 * Loads the image with `id` through the cache. The previous image stays
 * available while the next one loads, so the viewer never flashes empty;
 * results for an image that is no longer selected are ignored.
 */
export function useLoadedImage(cache: CachedLoader<LoadedImage>, id: string | null) {
  const [image, setImage] = useState<LoadedImage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  useEffect(() => {
    if (!id) {
      setImage(null)
      return
    }
    let current = true
    setLoadingId(id)
    setError(null)
    cache.get(id).then(
      (loaded) => {
        if (!current) return
        setImage(loaded)
        setLoadingId(null)
      },
      (cause: unknown) => {
        if (!current) return
        setImage(null)
        setError(errorText(cause))
        setLoadingId(null)
      },
    )
    return () => {
      current = false
    }
  }, [cache, id])

  return { image, error, loading: loadingId !== null }
}
