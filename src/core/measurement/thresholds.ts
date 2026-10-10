import type { ProjectFile } from '../project/projectFile'
import { measuredChannels } from '../settings/channelRules'
import type { Settings } from '../settings/schema'

// Project thresholds: project.json `thresholds`, scope value -> channel ->
// cutoff, in the measurement domain and inclusive. Which scope value an
// image uses comes from `settings.measurement.thresholds`: one global value
// ("*"), one per value of a pattern field (e.g. per patient), or one per
// image. Pure.

export type Thresholds = ProjectFile['thresholds']

/** The scope value of the global scope. */
export const GLOBAL_THRESHOLD = '*'

type ImageRef = { name: string; fields: Record<string, string> }

/** Measured channels the settings threshold, in settings order. */
export function thresholdedChannels(settings: Settings): string[] {
  const { scope, channels } = settings.measurement.thresholds
  return scope === 'none' ? [] : measuredChannels(settings).filter((channel) => channels.includes(channel))
}

/** The scope value an image's thresholds are stored under; null when nothing is thresholded. */
export function thresholdKey(settings: Settings, image: ImageRef): string | null {
  const { scope, field } = settings.measurement.thresholds
  if (scope === 'none') return null
  if (scope === 'global') return GLOBAL_THRESHOLD
  if (scope === 'image') return image.name
  return image.fields[field ?? ''] ?? ''
}

/** Every scope value the images use, sorted like Python strings. */
export function thresholdKeys(settings: Settings, images: readonly ImageRef[]): string[] {
  const keys = new Set<string>()
  for (const image of images) {
    const key = thresholdKey(settings, image)
    if (key !== null) keys.add(key)
  }
  return [...keys].sort()
}

/** A scope value in words: "patient 3", "image A1ROI1", or "every image". */
export function describeThresholdKey(settings: Settings, key: string): string {
  const { scope, field } = settings.measurement.thresholds
  if (scope === 'field') return `${field} ${key}`
  if (scope === 'image') return `image ${key}`
  return 'every image'
}

/** What scope values are: the pattern field ("patient"), "image", or null for one global value. */
export function thresholdScopeName(settings: Settings): string | null {
  const { scope, field } = settings.measurement.thresholds
  if (scope === 'field') return field ?? null
  return scope === 'image' ? 'image' : null
}

/** A scope value under its scope's name, as a list shows it: "3", "no patient", or "every image". */
export function thresholdKeyLabel(settings: Settings, key: string): string {
  const name = thresholdScopeName(settings)
  if (name === null) return 'every image'
  return key === '' ? `no ${name}` : key
}

/**
 * The cutoff for one image and channel: 0 for channels without thresholds,
 * undefined when the project has none set yet (the export scores with 0).
 */
export function cutoff(settings: Settings, thresholds: Thresholds, image: ImageRef, channel: string): number | undefined {
  const key = thresholdKey(settings, image)
  if (key === null || !thresholdedChannels(settings).includes(channel)) return 0
  return thresholds[key]?.[channel]
}

/** Sets one cutoff, or removes it with null (and its scope value once empty). */
export function setThreshold(thresholds: Thresholds, key: string, channel: string, value: number | null): Thresholds {
  const { [channel]: _removed, ...others } = thresholds[key] ?? {}
  const channels = value === null ? others : { ...others, [channel]: value }
  const { [key]: _previous, ...rest } = thresholds
  return Object.keys(channels).length > 0 ? { ...rest, [key]: channels } : rest
}
