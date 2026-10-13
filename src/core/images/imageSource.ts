import { stat } from 'node:fs/promises'
import path from 'node:path'
import type { GroupedImage } from '../grouping/groupFiles'
import type { ChannelSettings } from '../settings/schema'

/**
 * What an image's pixels are decoded from, as one string: each file's path
 * (below the data folder), channel, size and modification time, plus the
 * channel rules when a multichannel file's channels are labelled by them.
 *
 * Image ids follow image names, so the same id can stand for other pixels
 * after a regrouping (a channel rule now picks another file) or when a file
 * is replaced on disk. Decoded-image and embedding caches and measurement
 * stamps include this, so they notice. Paths are relative: a data folder
 * that moved still matches.
 */
export async function imageSource(
  dataRoot: string,
  image: GroupedImage,
  channels: readonly ChannelSettings[],
): Promise<string> {
  const files = await Promise.all(
    image.files.map(async (file) => {
      const { size, mtimeMs } = await stat(path.join(dataRoot, file.path))
      return [file.path, file.channel, size, mtimeMs]
    }),
  )
  // Only labels and matches reach loadImage; colours and roles don't change pixels.
  const embedded = image.files.some((file) => file.channel === null)
  const rules = embedded ? channels.map((channel) => [channel.label, channel.match]) : []
  return JSON.stringify({ files, rules })
}
