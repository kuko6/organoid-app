// The design system's channel colours, offered by name in the channel
// editor. Their values live in the tokens (tokens.css), which colour-blind
// mode overrides (red becomes magenta), so they are read from CSS when used.

export type NamedColour = { name: string; hex: string }

export const CHANNEL_COLOUR_TOKENS: { name: string; token: string }[] = [
  { name: 'Blue', token: 'channel-nuclei' },
  { name: 'Green', token: 'channel-green' },
  { name: 'Red', token: 'channel-red' },
  { name: 'Magenta', token: 'channel-far-red' },
  { name: 'Grey', token: 'channel-brightfield' },
]

/** The channel colours as the current theme and colour mode define them. */
export function channelPalette(): NamedColour[] {
  const style = getComputedStyle(document.documentElement)
  return CHANNEL_COLOUR_TOKENS.map(({ name, token }) => ({ name, hex: style.getPropertyValue(`--${token}`).trim() }))
}

/** A colour's name in the palette, or "Custom" for one picked by hand. */
export function colourName(hex: string, palette: readonly NamedColour[]): string {
  return palette.find((colour) => colour.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'Custom'
}
