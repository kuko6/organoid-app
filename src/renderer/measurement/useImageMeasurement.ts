import { useEffect, useState } from 'react'
import type { AnnotationObject } from '../../core/annotations/types'
import type { ImageMeasurement } from '../../core/protocol'
import { callCore, errorText } from '../lib/coreClient'

/** Edits must pause this long before the objects are measured again (ms). */
const MEASURE_DELAY = 300

/**
 * The open image's committed objects as the core measures them (the same
 * values the export writes). Measured again once edits pause; the previous
 * result stays until the new one arrives.
 */
export function useImageMeasurement(args: {
  projectDir: string
  imageId: string | null
  /** The document's committed objects: a new array exactly when they change. */
  objects: readonly AnnotationObject[]
  enabled: boolean
}) {
  const { projectDir, imageId, objects, enabled } = args
  const [result, setResult] = useState<{ imageId: string; measurement: ImageMeasurement } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !imageId) return
    let current = true
    const timer = window.setTimeout(() => {
      callCore('measureObjects', { projectDir, imageId, objects: [...objects] }).then(
        (measurement) => {
          if (!current) return
          setResult({ imageId, measurement })
          setError(null)
        },
        (cause: unknown) => {
          if (current) setError(errorText(cause))
        },
      )
    }, MEASURE_DELAY)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [enabled, projectDir, imageId, objects])

  return {
    measurement: result && result.imageId === imageId ? result.measurement : null,
    error,
  }
}
