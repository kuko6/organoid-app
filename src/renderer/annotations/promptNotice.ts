import type { UnmetPoints } from '../../core/segmentation/samPrompts'

/**
 * What to say when an outline doesn't follow every click, or null when it
 * does. It names which clicks, so they can be found on the image: ones meant
 * to be inside that are outside, and ones meant to be outside that are inside.
 * It doesn't tell anyone to outline again: changing a click already does.
 */
export function unmetClicksNotice(unmet: UnmetPoints): string | null {
  const total = unmet.positive + unmet.negative
  if (total === 0) return null
  const clicks = (count: number, purpose: string, where: string) =>
    `${count} click${count === 1 ? '' : 's'} to ${purpose} ${count === 1 ? 'is' : 'are'} ${where}`
  const parts = [
    ...(unmet.positive > 0 ? [clicks(unmet.positive, 'include', 'outside the outline')] : []),
    ...(unmet.negative > 0 ? [clicks(unmet.negative, 'exclude', unmet.positive > 0 ? 'inside it' : 'inside the outline')] : []),
  ]
  const them = total === 1 ? 'it' : 'them'
  return `${parts.join(' and ')}: the outline couldn't follow ${them}. Move or remove ${them}, or add more clicks.`
}
