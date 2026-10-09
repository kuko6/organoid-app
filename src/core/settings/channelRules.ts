import type { ChannelSettings } from './schema'

/**
 * Maps channel text to a configured channel. The text is whatever names a
 * channel in the data: the `channel` group of a file name, or a channel name
 * embedded in a multichannel file (OME-XML). Each channel's `match` is a
 * case-insensitive regex; the first matching channel wins, so settings order
 * doubles as priority.
 */
export type ChannelMatcher = (text: string) => ChannelSettings | null

export function channelMatcher(channels: readonly ChannelSettings[]): ChannelMatcher {
  const rules = channels.map((channel) => ({ channel, test: new RegExp(channel.match, 'i') }))
  return (text) => rules.find((rule) => rule.test.test(text))?.channel ?? null
}

/** Channels whose role is "measure", in settings order. */
export function measuredChannels(settings: { channels: readonly ChannelSettings[] }): string[] {
  return settings.channels.filter((channel) => channel.roles.includes('measure')).map((channel) => channel.label)
}
