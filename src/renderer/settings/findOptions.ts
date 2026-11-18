import type { Settings } from '../../core/settings/schema'

// The Channels step's words for `settings.segmentation.find`: what Outline
// all images outlines in each image. Written for the bench: which objects
// end up outlined, not how they are found.

type Find = Settings['segmentation']['find']

export const FIND_OBJECTS: readonly { value: Find['objects']; name: string; hint: string }[] = [
  {
    value: 'largest',
    name: 'One object per image (the largest)',
    hint: 'For one spheroid per well: the largest object in each image is outlined, smaller pieces such as debris are left alone.',
  },
  {
    value: 'all',
    name: 'Every object',
    hint: 'Every object at least as large as below is outlined, for images with several (organoids).',
  },
]

/** A minimum area as typed, or null when it isn't one (whole pixels, at least one). */
export function minAreaValue(value: number): number | null {
  return Number.isInteger(value) && value >= 1 ? value : null
}

/** How large the smallest outlined object is, as the width of a disc of that area. */
export function minAreaHint(minArea: number): string {
  const across = Math.round(2 * Math.sqrt(minArea / Math.PI))
  return `Smaller objects are left alone. ${minArea.toLocaleString('en-US')} pixels is a disc about ${across} px across.`
}

/** What comparing with a second channel does, for the Channels step. */
export const COMPARE_HINT =
  'A channel where the whole object shows, like a nuclear stain. Outlines are picked to agree with it as well, and ! marks the ones that don\'t. Debris that is bright in it can pull an outline towards it.'

/** The channels to compare with: none, or any channel but the one the model sees. */
export function compareChoices(channels: readonly string[], modelInputs: readonly string[]): { value: string; label: string }[] {
  return [
    { value: '', label: 'Nothing else' },
    ...channels.filter((label) => !modelInputs.includes(label)).map((label) => ({ value: label, label })),
  ]
}
