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
