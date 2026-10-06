import { channelMatcher } from '../settings/channelRules'
import type { Settings } from '../settings/schema'

// Turns a list of file paths into images, driven only by the settings. This is
// pure (no filesystem access) so the wizard can re-run it on every keystroke
// of the pattern editor and show the result as a live table.

export type GroupingSettings = Pick<Settings, 'inputs' | 'channels'>

export type ParsedFile = {
  /** Path below the data folder, always with "/" separators. */
  path: string
  /** Named groups except `channel`. */
  fields: Record<string, string>
  /** Channel text captured by the pattern; null for multichannel files. */
  rawChannel: string | null
  /** Channel label from the first matching rule; null if none or embedded. */
  channel: string | null
}

export type ImageFile = {
  path: string
  /** Null for multichannel files (channels come from the file itself). */
  channel: string | null
}

export type GroupedImage = {
  /** Stable identity: the JSON-encoded image-key values. */
  id: string
  /** Display name and per-image file name stem. */
  name: string
  fields: Record<string, string>
  /** Sorted in the settings' channel order. */
  files: ImageFile[]
  /** Required channels that no file provides (empty for multichannel files). */
  missing: string[]
}

export type GroupingIssue =
  | { kind: 'unmatched'; path: string }
  | { kind: 'unknown-channel'; path: string; rawChannel: string }
  | { kind: 'duplicate-channel'; image: string; channel: string; paths: string[] }
  | { kind: 'incomplete'; image: string; missing: string[] }
  | { kind: 'conflicting-field'; image: string; field: string; values: string[] }
  | { kind: 'duplicate-name'; name: string; count: number }

export type GroupingResult = {
  images: GroupedImage[]
  /** Every candidate file with how it parsed, for the preview table. */
  files: ParsedFile[]
  issues: GroupingIssue[]
  /** Files skipped by the extension or include/exclude filters. */
  ignored: number
}

const EMBEDDED_CHANNEL = '(file channels)'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function normalizePath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^\.?\//, '')
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Fill `{field}` placeholders; unknown fields render as empty text. */
export function renderImageName(
  template: string | undefined,
  imageKey: string[],
  fields: Record<string, string>,
): string {
  if (template) {
    return template.replace(/\{([^{}]+)\}/g, (_, name: string) => fields[name] ?? '')
  }
  const name = imageKey.map((key) => fields[key] ?? '').join('_')
  return name || 'image'
}

export function groupFiles(paths: readonly string[], settings: GroupingSettings): GroupingResult {
  const { inputs, channels } = settings
  const pattern = new RegExp(inputs.pattern)
  const include = inputs.include ? new RegExp(inputs.include) : null
  const exclude = inputs.exclude ? new RegExp(inputs.exclude) : null
  const extensions = inputs.extensions.map((extension) => extension.toLowerCase())
  const matchChannel = channelMatcher(channels)
  const channelOrder = new Map(channels.map((channel, index) => [channel.label, index]))

  const issues: GroupingIssue[] = []
  const files: ParsedFile[] = []
  let ignored = 0

  for (const original of paths) {
    const path = normalizePath(original)
    const name = fileName(path)
    const subject = inputs.matchOn === 'filename' ? name : path
    if (
      !extensions.some((extension) => name.toLowerCase().endsWith(extension)) ||
      (include && !include.test(subject)) ||
      (exclude && exclude.test(subject))
    ) {
      ignored += 1
      continue
    }
    const match = pattern.exec(subject)
    if (!match) {
      issues.push({ kind: 'unmatched', path })
      continue
    }
    const fields: Record<string, string> = {}
    let rawChannel: string | null = null
    for (const [group, value] of Object.entries(match.groups ?? {})) {
      if (group === 'channel') rawChannel = value ?? ''
      else if (value !== undefined) fields[group] = value
    }
    let channel: string | null = null
    if (rawChannel !== null) {
      channel = matchChannel(rawChannel)?.label ?? null
      if (channel === null) {
        issues.push({ kind: 'unknown-channel', path, rawChannel })
      }
    }
    files.push({ path, fields, rawChannel, channel })
  }

  // Group by image key. Files whose channel text matched no rule stay in the
  // preview table but cannot join an image.
  const groups = new Map<string, ParsedFile[]>()
  for (const file of files) {
    if (file.rawChannel !== null && file.channel === null) continue
    const id = JSON.stringify(inputs.imageKey.map((key) => file.fields[key] ?? ''))
    const group = groups.get(id)
    if (group) group.push(file)
    else groups.set(id, [file])
  }

  const images: GroupedImage[] = []
  for (const [id, members] of groups) {
    const fields = { ...members[0].fields }
    const name = renderImageName(inputs.imageName, inputs.imageKey, fields)

    // Fields outside the image key should agree across an image's files
    // (e.g. a "z" group left out of the key would make slices collide).
    for (const field of Object.keys(fields)) {
      const values = [...new Set(members.map((member) => member.fields[field]))]
      if (values.length > 1) {
        issues.push({ kind: 'conflicting-field', image: name, field, values })
      }
    }

    const byChannel = new Map<string, ParsedFile[]>()
    for (const member of members) {
      const channel = member.channel ?? EMBEDDED_CHANNEL
      byChannel.set(channel, [...(byChannel.get(channel) ?? []), member])
    }
    const imageFiles: ImageFile[] = []
    for (const [channel, candidates] of byChannel) {
      if (candidates.length > 1) {
        issues.push({
          kind: 'duplicate-channel',
          image: name,
          channel,
          paths: candidates.map((candidate) => candidate.path).sort(collator.compare),
        })
      }
      // Keep the first by natural path order so the choice is deterministic.
      const kept = [...candidates].sort((a, b) => collator.compare(a.path, b.path))[0]
      imageFiles.push({ path: kept.path, channel: kept.channel })
    }
    imageFiles.sort(
      (a, b) =>
        (channelOrder.get(a.channel ?? '') ?? -1) - (channelOrder.get(b.channel ?? '') ?? -1),
    )

    const embedded = imageFiles.some((file) => file.channel === null)
    const present = new Set(imageFiles.map((file) => file.channel))
    const missing = embedded
      ? []
      : channels
          .filter((channel) => channel.required && !present.has(channel.label))
          .map((channel) => channel.label)
    if (missing.length > 0) issues.push({ kind: 'incomplete', image: name, missing })

    images.push({ id, name, fields, files: imageFiles, missing })
  }

  images.sort((a, b) => collator.compare(a.name, b.name))

  const nameCounts = new Map<string, number>()
  for (const image of images) nameCounts.set(image.name, (nameCounts.get(image.name) ?? 0) + 1)
  for (const [name, count] of nameCounts) {
    if (count > 1) issues.push({ kind: 'duplicate-name', name, count })
  }

  return { images, files, issues, ignored }
}
