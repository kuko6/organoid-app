import type { GroupingResult } from '../../core/grouping/groupFiles'

// What the Channels step shows next to the channel rules: how many files
// each channel found, and every channel text in the file names.

export type SeenChannel = {
  /** The channel text as the file names have it. */
  text: string
  /** The channel it becomes; null when no rule recognises it. */
  label: string | null
  files: number
}

/** Files per channel label. */
export function channelFileCounts(result: GroupingResult): Map<string, number> {
  const counts = new Map<string, number>()
  for (const file of result.files) {
    if (file.channel !== null) counts.set(file.channel, (counts.get(file.channel) ?? 0) + 1)
  }
  return counts
}

/** Every channel text found in the file names, the commonest first. */
export function seenChannelTexts(result: GroupingResult): SeenChannel[] {
  const seen = new Map<string, SeenChannel>()
  for (const file of result.files) {
    if (file.rawChannel === null) continue
    const entry = seen.get(file.rawChannel) ?? { text: file.rawChannel, label: file.channel, files: 0 }
    entry.files += 1
    seen.set(file.rawChannel, entry)
  }
  return [...seen.values()].sort((a, b) => b.files - a.files || a.text.localeCompare(b.text))
}
