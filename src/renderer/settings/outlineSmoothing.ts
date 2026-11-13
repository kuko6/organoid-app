// The Channels step's choices for `settings.segmentation.smoothing`: a few
// named strengths rather than a bare number. The number counts pixels of the
// model's mask, which grow with the image, so a strength means the same on
// small and large images and nobody has to know what a sigma is.

export type SmoothingOption = { value: string; label: string }

const LEVELS: readonly { strength: number; name: string }[] = [
  { strength: 0, name: 'None' },
  { strength: 0.5, name: 'Light' },
  { strength: 1, name: 'Medium' },
  { strength: 2, name: 'Strong' },
]

/**
 * The strengths on offer, weakest first. A value set elsewhere (a shared
 * template, an edited project file) is listed among them as "Custom", so
 * opening the settings never changes it.
 */
export function smoothingOptions(current: number): SmoothingOption[] {
  const levels = LEVELS.some((level) => level.strength === current)
    ? LEVELS
    : [...LEVELS, { strength: current, name: `Custom (${current})` }].sort((a, b) => a.strength - b.strength)
  return levels.map(({ strength, name }) => ({ value: String(strength), label: name }))
}
