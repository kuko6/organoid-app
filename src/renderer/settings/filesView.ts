import type { GroupedImage, GroupingResult } from '../../core/grouping/groupFiles'
import { patternFields } from '../../core/settings/columns'
import { placeholders, type Settings } from '../../core/settings/schema'
import { count, listText } from '../lib/words'
import type { Grouping } from './useGrouping'

// What the Files step says about the grouping: the notice above the image
// table and the example under the image name.

export type Notice = { kind: 'success' | 'warning' | 'error'; title: string; text: string }

/** Channel names of an image's files; a multichannel file's channels come from the file. */
function channelNames(image: GroupedImage): string[] {
  return image.files.map((file) => file.channel ?? 'channels from the file')
}

/** How the files became images: all well (success), with issues (warning), or no images at all (error). */
export function groupingNotice(result: GroupingResult): Notice {
  const files = result.files.length
  const images = result.images.length
  const skipped = result.ignored.length
  const skippedText =
    skipped > 0 ? `${count(skipped, 'file')} skipped by the file types or rules.` : 'No files were skipped.'
  if (images === 0) {
    return {
      kind: 'error',
      title: files === 0 ? 'The pattern matches none of the files' : 'The files make no images',
      text: `The problems below say why. ${skippedText}`,
    }
  }
  const complete = result.images.filter((image) => image.missing.length === 0)
  const title = `${count(files, 'file')} make ${count(images, 'image')}`
  if (complete.length === images && result.issues.length === 0) {
    // Optional channels can be missing from some images: name the ones all have.
    const others = complete.slice(1).map((image) => new Set(channelNames(image)))
    const shared = channelNames(complete[0]).filter((name) => others.every((names) => names.has(name)))
    return {
      kind: 'success',
      title: `${title}, all complete`,
      text: `${shared.length > 0 ? `Each image has ${listText(shared)}. ` : ''}${skippedText}`,
    }
  }
  return {
    kind: 'warning',
    title: `${title}, ${complete.length === images ? 'all' : complete.length} complete`,
    text: `${count(result.issues.length, 'problem')} to look at below. ${skippedText}`,
  }
}

/**
 * Channels of the settings that no image has a file for, e.g. because their
 * files are skipped: every image counts as missing them while they stay.
 * None when channels come from the files themselves (multichannel files).
 */
export function absentChannels(result: GroupingResult, settings: Settings): string[] {
  const files = result.images.flatMap((image) => image.files)
  if (files.length === 0 || files.some((file) => file.channel === null)) return []
  const present = new Set(files.map((file) => file.channel))
  return settings.channels.map((channel) => channel.label).filter((label) => !present.has(label))
}

/** The image name worked out for an example image: "A1 and ROI1 make A1ROI1." */
export function imageNameExample(settings: Settings, image: GroupedImage | undefined): string | null {
  if (!image) return null
  const { imageName, imageKey } = settings.inputs
  const fields = imageName ? placeholders(imageName) : imageKey
  const values = fields.map((field) => image.fields[field]).filter((value): value is string => Boolean(value))
  if (values.length === 0) return null
  return `${listText(values)} ${values.length === 1 ? 'makes' : 'make'} ${image.name}.`
}

/**
 * Whether the pattern needs a look: it can't be read, makes no images, or
 * leaves files unmatched. The "How file names are read" fold opens then.
 */
export function needsPattern(grouping: Grouping): boolean {
  if ('error' in grouping) return true
  const { result } = grouping
  return result.images.length === 0 || result.issues.some((issue) => issue.kind === 'unmatched')
}

/** The fold's line: which fields the names give ("well and roi from each file name"). */
export function readingSummary(settings: Settings): string {
  const fields = patternFields(settings)
  if (fields.length === 0) return 'No fields yet: write a pattern for the file names'
  const from = settings.inputs.matchOn === 'filename' ? 'each file name' : 'each path in the folder'
  return `${listText(fields)} from ${from}. Open to change the pattern.`
}

