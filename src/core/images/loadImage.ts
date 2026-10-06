import path from 'node:path'
import type { GroupedImage } from '../grouping/groupFiles'
import { channelMatcher } from '../settings/channelRules'
import type { ChannelSettings } from '../settings/schema'
import { averagePlanes, intensityStats, unifyPixelTypes } from './pixels'
import { readTiffPlanes, type TiffPlane } from './readTiff'
import { MAX_CHANNELS, MAX_IMAGE_SIDE, type LoadedImage } from './types'

type NamedPlane = { label: string; sourceName: string | null; plane: TiffPlane }

/**
 * Decodes every file of one image into its channels.
 *
 * - A file the pattern assigned to a channel becomes that channel (several
 *   samples, e.g. RGB, are averaged into one plane).
 * - A multichannel file contributes all its channels, labelled through the
 *   settings' channel rules by their embedded names.
 */
export async function loadImage(
  dataRoot: string,
  image: GroupedImage,
  channels: readonly ChannelSettings[],
): Promise<LoadedImage> {
  const matchChannel = channelMatcher(channels)
  const named: NamedPlane[] = []

  for (const file of image.files) {
    const planes = await readTiffPlanes(path.join(dataRoot, file.path))
    if (planes.length === 0) throw new Error(`${file.path} contains no image`)
    if (file.channel !== null) {
      const plane = { ...planes[0], data: averagePlanes(planes.map((each) => each.data)) }
      named.push({ label: file.channel, sourceName: null, plane })
      continue
    }
    planes.forEach((plane, index) => {
      const label = matchChannel(plane.name ?? '')?.label ?? plane.name ?? `Channel ${index + 1}`
      named.push({ label, sourceName: plane.name, plane })
    })
  }

  const [first] = named
  if (!first) throw new Error(`${image.name} has no files`)
  const { width, height } = first.plane
  const mismatched = named.find(({ plane }) => plane.width !== width || plane.height !== height)
  if (mismatched) {
    throw new Error(
      `${image.name}: ${mismatched.label} is ${mismatched.plane.width}×${mismatched.plane.height}, ` +
        `${first.label} is ${width}×${height}. All channels of an image must have the same size.`,
    )
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
    throw new Error(`${image.name} is ${width}×${height}; images up to ${MAX_IMAGE_SIDE} px per side are supported.`)
  }
  if (named.length > MAX_CHANNELS) {
    throw new Error(`${image.name} has ${named.length} channels; at most ${MAX_CHANNELS} can be shown.`)
  }

  const { pixelType, planes } = unifyPixelTypes(named.map(({ plane }) => plane.data))
  const labels = uniqueLabels(named.map(({ label }) => label))
  return {
    id: image.id,
    width,
    height,
    pixelType,
    channels: named.map(({ sourceName }, index) => ({
      label: labels[index],
      sourceName,
      data: planes[index],
      ...intensityStats(planes[index]),
    })),
  }
}

/** Two embedded channels matching one rule stay distinguishable: "GFP", "GFP 2". */
function uniqueLabels(labels: string[]): string[] {
  const seen = new Map<string, number>()
  return labels.map((label) => {
    const count = (seen.get(label) ?? 0) + 1
    seen.set(label, count)
    return count === 1 ? label : `${label} ${count}`
  })
}
