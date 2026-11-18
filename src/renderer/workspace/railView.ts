import type { GroupedImage } from '../../core/grouping/groupFiles'
import type { ImageGroup, Statuses } from './imageGroups'

/** A group as the rail lists it: the images that pass the filter, and the whole group's progress. */
export type RailGroup = {
  key: string
  heading: string
  images: GroupedImage[]
  done: number
  total: number
}

export type RailFilter = {
  /** Matches any part of an image's name or field values, ignoring case. */
  query: string
  unfinishedOnly: boolean
}

export function isDone(statuses: Statuses, image: GroupedImage): boolean {
  return statuses[image.name] === 'done'
}

/**
 * The image has an outline Outline all images wasn't sure of and isn't done:
 * the rail marks it "!". Marking it done says it was checked.
 */
export function needsCheck(doubtful: ReadonlySet<string>, statuses: Statuses, image: GroupedImage): boolean {
  return doubtful.has(image.name) && !isDone(statuses, image)
}

function matches(image: GroupedImage, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [image.name, ...Object.values(image.fields)].some((text) => text.toLowerCase().includes(needle))
}

/**
 * The groups the rail lists. Groups with nothing left after filtering are
 * hidden; the others keep their whole group's done/total, so filtering never
 * changes the progress they show.
 */
export function railGroups(
  groups: readonly ImageGroup[],
  groupBy: string | undefined,
  statuses: Statuses,
  filter: RailFilter,
): RailGroup[] {
  return groups.flatMap((group) => {
    const images = group.images.filter(
      (image) => matches(image, filter.query) && !(filter.unfinishedOnly && isDone(statuses, image)),
    )
    if (images.length === 0) return []
    return [
      {
        key: group.key,
        heading: groupHeading(groupBy, group.key),
        images,
        done: group.images.filter((image) => isDone(statuses, image)).length,
        total: group.images.length,
      },
    ]
  })
}

/** "patient 1" (shown in capitals), or "no patient" for images without the field. */
export function groupHeading(groupBy: string | undefined, key: string): string {
  if (!groupBy) return ''
  return key ? `${groupBy} ${key}` : `no ${groupBy}`
}

/** The project's progress: "5 of 12 done" and the share for the bar (0-100, whole percent). */
export function railProgress(images: readonly GroupedImage[], statuses: Statuses): { text: string; percent: number } {
  const done = images.filter((image) => isDone(statuses, image)).length
  return {
    text: `${done} of ${images.length} done`,
    percent: images.length === 0 ? 0 : Math.round((done / images.length) * 100),
  }
}

/** What the rail says when the filter leaves nothing to list. */
export function emptyRailMessage(filter: RailFilter): string {
  if (filter.query.trim()) return `No image matches “${filter.query.trim()}”.`
  return filter.unfinishedOnly ? 'Every image is done.' : 'No images.'
}
