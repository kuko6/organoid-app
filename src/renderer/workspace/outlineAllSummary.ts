import type { OutlineAllProgress } from '../annotations/outlineAll'

/** Image names beyond this many are counted, not listed. */
const LISTED_IMAGES = 3

/**
 * Outline all images at the top of the image list, as sentences without their
 * full stops, one per line: what it is doing, then what came of it. `details`
 * is the tooltip: every image and failure. Pure.
 */
export type OutlineAllSummary = { text: string; warnings: string[]; details: string }

export function outlineAllSummary(progress: OutlineAllProgress): OutlineAllSummary {
  const { total, done, outlined, empty, doubtful, skipped, failed } = progress
  if (progress.running) {
    return { text: `Outlining ${Math.min(done + 1, total)} of ${total}…`, warnings: [], details: 'Outline all images is running' }
  }
  if (total === 0) {
    return { text: 'Nothing to outline: every image has outlines or is marked done', warnings: [], details: '' }
  }
  const images = `${outlined.length} of ${total} ${total === 1 ? 'image' : 'images'}`
  const warnings = [
    ...(empty.length > 0 ? [`Nothing found in ${listed(empty)}`] : []),
    ...(doubtful.length > 0 ? [`Marked ! to check: ${listed(doubtful)}`] : []),
    ...(failed.length > 0 ? [`${failed.length} failed`] : []),
  ]
  const details = [
    empty.length > 0 && `Nothing found in: ${empty.join(', ')}`,
    doubtful.length > 0 && `Outline may be off (marked ! in the list): ${doubtful.join(', ')}`,
    skipped.length > 0 && `Left as they were (someone started on them): ${skipped.join(', ')}`,
    ...failed.map(({ name, error }) => `${name} failed: ${error}`),
  ].filter((line): line is string => Boolean(line))
  return {
    text: progress.stopped ? `Stopped after outlining ${images}` : `Outlined ${images}`,
    warnings,
    details: details.join('\n'),
  }
}

/** The button's tooltip: what a run would do now, or why there is nothing for it to do. */
export function outlineAllTitle(remaining: number): string {
  if (remaining === 0) {
    return 'Every image has outlines or is marked done. Outline all images only outlines images without outlines, so it never replaces your work.'
  }
  const images = remaining === 1 ? "the image with no outlines that isn't" : `the ${remaining} images with no outlines that aren't`
  return `Outlines the objects in ${images} marked done, as the project settings say (Channels, Auto-outline). Check and correct each one, then press N for the next unfinished image.`
}

function listed(names: readonly string[]): string {
  const shown = names.slice(0, LISTED_IMAGES).join(', ')
  return names.length > LISTED_IMAGES ? `${shown} and ${names.length - LISTED_IMAGES} more` : shown
}
