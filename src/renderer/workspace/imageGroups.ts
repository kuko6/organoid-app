import type { GroupedImage } from '../../core/grouping/groupFiles'

export type ImageGroup = {
  /** The group field's value; "" when the project doesn't group. */
  key: string
  images: GroupedImage[]
}

/**
 * Groups images by one metadata field (the settings' `navigator.groupBy`),
 * keeping the images' order inside each group and ordering groups by their
 * first image. Flattening the groups gives the navigation order.
 */
export function groupImages(images: readonly GroupedImage[], groupBy: string | undefined): ImageGroup[] {
  const groups = new Map<string, GroupedImage[]>()
  for (const image of images) {
    const key = groupBy ? (image.fields[groupBy] ?? '') : ''
    const members = groups.get(key)
    if (members) members.push(image)
    else groups.set(key, [image])
  }
  return [...groups].map(([key, members]) => ({ key, images: members }))
}

/** The image `step` places away in `order`, or null past either end. */
export function neighbour(order: readonly GroupedImage[], id: string | null, step: number): GroupedImage | null {
  const index = order.findIndex((image) => image.id === id)
  if (index < 0) return order[0] ?? null
  return order[index + step] ?? null
}

/**
 * The first unfinished image after `id` in `order`, wrapping around to the
 * start; null when every other image is finished.
 */
export function nextUnfinished(
  order: readonly GroupedImage[],
  id: string | null,
  isDone: (image: GroupedImage) => boolean,
): GroupedImage | null {
  const start = order.findIndex((image) => image.id === id)
  for (let offset = 1; offset <= order.length; offset++) {
    const candidate = order[(start + offset) % order.length]
    if (candidate.id !== id && !isDone(candidate)) return candidate
  }
  return null
}

/** Image name -> status, as in project.json; absent means not done. */
export type Statuses = Record<string, 'done'>

/** Marks one image done or not done. */
export function setDone(statuses: Statuses, name: string, done: boolean): Statuses {
  if (done) return { ...statuses, [name]: 'done' }
  const { [name]: _removed, ...rest } = statuses
  return rest
}
