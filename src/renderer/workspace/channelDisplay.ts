import { pixelTypeRange } from '../../core/images/pixels'
import type { LoadedImage } from '../../core/images/types'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ChannelSettings } from '../../core/settings/schema'

// How each channel of the open image is shown, and the edits to it. Display
// state is stored per channel *label* in project.json, so a colour, a hidden
// channel or a contrast window carries over to every image.
// Precedence: the project's display state, then the channel's settings, then
// fallbacks.

export type DisplayState = ProjectFile['display']

export type ChannelView = {
  label: string
  color: string
  visible: boolean
  /** The saved window, or the pixel type's full range when none is saved. */
  contrast: [number, number]
  /** This image's suggested window; "Auto" saves it as the channel's window. */
  autoContrast: [number, number]
  /** Darkest and brightest pixel of this image, for contrast inputs. */
  range: [number, number]
}

/** For channels no settings entry describes (e.g. unmatched OME names). */
const FALLBACK_COLORS = ['#ffffff', '#ff5ad1', '#ffd23f', '#3fd0ff', '#ff8c3f']

export function resolveChannels(
  image: LoadedImage,
  settings: readonly ChannelSettings[],
  display: DisplayState,
): ChannelView[] {
  return image.channels.map((channel, index) => {
    const saved = display[channel.label] ?? {}
    const configured = settings.find((entry) => entry.label === channel.label)
    return {
      label: channel.label,
      color: saved.color ?? configured?.color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length],
      visible: saved.visible ?? configured?.visible ?? true,
      // Float images have no type range; their own min/max is the closest neutral window.
      contrast: saved.contrast ?? pixelTypeRange(image.pixelType) ?? channel.range,
      autoContrast: channel.autoContrast,
      range: channel.range,
    }
  })
}

export type ChannelPatch = { color?: string; visible?: boolean; contrast?: [number, number] | null }

/** Sets one channel's display fields; `contrast: null` returns it to the full range. */
export function patchChannel(display: DisplayState, label: string, patch: ChannelPatch): DisplayState {
  const { contrast, ...rest } = { ...display[label], ...patch }
  return { ...display, [label]: contrast === null || contrast === undefined ? rest : { ...rest, contrast } }
}

/**
 * Shows only one channel; soloing the channel that is already the only one
 * visible shows every channel again.
 */
export function soloChannel(display: DisplayState, channels: readonly ChannelView[], index: number): DisplayState {
  const alreadySolo = channels.every((channel, at) => channel.visible === (at === index))
  return channels.reduce(
    (next, channel, at) => patchChannel(next, channel.label, { visible: alreadySolo || at === index }),
    display,
  )
}
