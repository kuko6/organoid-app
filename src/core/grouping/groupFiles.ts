import { imageFileKey } from '../annotations/fileNames'
import { channelMatcher } from '../settings/channelRules'
import { NO_SAMPLES, sampleFields, skipsImage } from '../settings/samples'
import type { Settings } from '../settings/schema'

// Turns a list of file paths into images, driven only by the settings. This is
// pure (no filesystem access) so the wizard can re-run it on every keystroke
// of the pattern editor and show the result as a live table. Samples add
// their fields to each image and drop the left-out ones that aren't measured.

export type GroupingSettings = Pick<Settings, 'inputs' | 'channels'> & Partial<Pick<Settings, 'samples'>>

export type ParsedFile = {
  /** Path below the data folder, always with "/" separators. */
  path: string
  /** Named groups except `channel` (the image's sample fields aren't here). */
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
  /** The pattern's fields, then the sample fields. */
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
  /** Images whose names would share their files (annotations, measurements). */
  | { kind: 'duplicate-name'; names: string[] }

/**
 * Why a file isn't a candidate: its type, no include rule matches, an
 * exclude rule does, or its image is left out in the samples (and not measured).
 */
export type IgnoredFile = { path: string; reason: 'extension' | 'not-included' | 'excluded' | 'left-out' }

export type GroupingResult = {
  images: GroupedImage[]
  /** Every candidate file with how it parsed, for the preview table. */
  files: ParsedFile[]
  issues: GroupingIssue[]
  /** Files skipped by the file types or the include/exclude rules. */
  ignored: IgnoredFile[]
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

/** Why a (normalised) path is ignored, or null when it is a candidate. */
export function fileFilter(inputs: GroupingSettings['inputs']): (path: string) => IgnoredFile['reason'] | null {
  const extensions = inputs.extensions.map((extension) => extension.toLowerCase())
  // An empty rule (one being typed) would match every path: it counts as none.
  const rules = (list: readonly string[]) => list.filter((rule) => rule !== '').map((rule) => new RegExp(rule))
  const include = rules(inputs.include)
  const exclude = rules(inputs.exclude)
  return (path) => {
    if (!extensions.some((extension) => fileName(path).toLowerCase().endsWith(extension))) return 'extension'
    if (include.length > 0 && !include.some((rule) => rule.test(path))) return 'not-included'
    return exclude.some((rule) => rule.test(path)) ? 'excluded' : null
  }
}

export function groupFiles(paths: readonly string[], settings: GroupingSettings): GroupingResult {
  const { inputs, channels } = settings
  const samples = settings.samples ?? NO_SAMPLES
  const pattern = new RegExp(inputs.pattern)
  const filter = fileFilter(inputs)
  const matchChannel = channelMatcher(channels)
  const channelOrder = new Map(channels.map((channel, index) => [channel.label, index]))

  const issues: GroupingIssue[] = []
  const files: ParsedFile[] = []
  const ignored: IgnoredFile[] = []

  for (const original of paths) {
    const path = normalizePath(original)
    const reason = filter(path)
    if (reason) {
      ignored.push({ path, reason })
      continue
    }
    const subject = inputs.matchOn === 'filename' ? fileName(path) : path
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
    if (skipsImage(samples, fields)) {
      ignored.push({ path, reason: 'left-out' })
      continue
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

    images.push({ id, name, fields: { ...fields, ...sampleFields(samples, fields) }, files: imageFiles, missing })
  }

  images.sort((a, b) => collator.compare(a.name, b.name))

  for (const clash of fileNameClashes(images)) {
    issues.push({ kind: 'duplicate-name', names: clash.map((image) => image.name) })
  }

  return { images, files, issues, ignored }
}

/**
 * Images whose names give one file name (`imageFileKey`), in groups of two
 * or more. They would overwrite each other's annotations and measurements,
 * so a project refuses them until the image name tells them apart.
 */
export function fileNameClashes(images: readonly GroupedImage[]): GroupedImage[][] {
  const byKey = new Map<string, GroupedImage[]>()
  for (const image of images) {
    const key = imageFileKey(image.name)
    byKey.set(key, [...(byKey.get(key) ?? []), image])
  }
  return [...byKey.values()].filter((group) => group.length > 1)
}

/** Why a project can't be created or regrouped with this result (empty when it can). */
export function groupingProblems(result: GroupingResult): string[] {
  const clashes = result.issues.filter((issue) => issue.kind === 'duplicate-name').length
  if (clashes === 0) return []
  const which = clashes === 1 ? 'One image name is' : `${clashes} image names are`
  return [
    `${which} shared by several images (listed under Files → images). ` +
      'Annotations are saved by image name, so put the fields that tell those images apart in the image name.',
  ]
}
