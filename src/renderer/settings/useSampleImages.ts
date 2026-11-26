import { useMemo } from 'react'
import { groupFiles } from '../../core/grouping/groupFiles'
import type { Settings } from '../../core/settings/schema'
import { keyValues, plateFor, plateWells, sampleKey } from './samplesView'

export type SampleImages = {
  /** The field samples are given for (chosen, else the default); null when the files give no field. */
  key: string | null
  /** The key values of every image, left-out ones included, in natural order. */
  imageKeys: string[]
  /** The plate's wells row by row when the key values are wells, else null (a table instead). */
  wells: string[][] | null
  /** What one key value is to people: a well, or the key field's own name. */
  noun: string
}

/**
 * The images the samples are given for: grouped without the samples, so
 * left-out ones are still there to take back in. Memoised on what grouping
 * reads, so editing samples doesn't regroup.
 */
export function useSampleImages(paths: readonly string[], settings: Settings): SampleImages {
  const { inputs, channels } = settings
  const images = useMemo(() => {
    try {
      return groupFiles(paths, { inputs, channels }).images
    } catch {
      return []
    }
  }, [paths, inputs, channels])
  const chosen = settings.samples.key
  return useMemo(() => {
    const key = sampleKey(settings, images)
    const imageKeys = key === null ? [] : keyValues(images, key)
    const plate = plateFor(imageKeys)
    return { key, imageKeys, wells: plate ? plateWells(plate, imageKeys) : null, noun: plate ? 'well' : (key ?? 'image') }
    // Of the samples, only the chosen key matters here (sampleKey reads the inputs too).
  }, [images, chosen, inputs])
}
