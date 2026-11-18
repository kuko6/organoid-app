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

/** What Outline all images does, above its choices. */
export const OUTLINE_ALL_INTRO =
  'Outlines every image that has no outlines yet in one go, from the button at the top of the image list, so you only check and correct them. Its choices are its own: Auto-outline\'s channel in the dock doesn\'t change them.'

/** What the channel Outline all images looks at is for. */
export const FIND_INPUT_HINT =
  'The channel objects are found in and outlined on, in every image. Pick the one where they stand out most clearly from the background.'

/** What comparing with a second channel does, for the Channels step. */
export const COMPARE_HINT =
  'A channel where the whole object shows, like a nuclear stain. Outlines are picked to agree with it as well, and ! marks the ones that don\'t. Debris that is bright in it can pull an outline towards it.'

/** The channels to compare with: none, or any channel but the ones Outline all images looks at. */
export function compareChoices(channels: readonly string[], findInputs: readonly string[]): { value: string; label: string }[] {
  return [
    { value: '', label: 'Nothing' },
    ...channels.filter((label) => !findInputs.includes(label)).map((label) => ({ value: label, label })),
  ]
}
