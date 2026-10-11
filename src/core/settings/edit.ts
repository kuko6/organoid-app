import { measuredChannels } from './channelRules'
import { patternFields } from './columns'
import { METRICS, type Metric, type Settings } from './schema'

// Edits the wizard makes to settings, each keeping them consistent (a
// renamed channel renamed everywhere, a removed one removed everywhere,
// metrics and fields in a stable order). Pure.

/**
 * Rename a channel label everywhere it is referenced (model inputs, threshold
 * channels), so editing a label in the wizard never leaves dangling references
 * that would fail validation.
 */
export function renameChannel(settings: Settings, from: string, to: string): Settings {
  if (from === to) return settings
  const swap = (label: string) => (label === from ? to : label)
  return {
    ...settings,
    channels: settings.channels.map((channel) =>
      channel.label === from ? { ...channel, label: to } : channel,
    ),
    segmentation: {
      ...settings.segmentation,
      inputs: Object.fromEntries(
        Object.entries(settings.segmentation.inputs).map(([slot, label]) => [slot, swap(label)]),
      ),
    },
    measurement: {
      ...settings.measurement,
      thresholds: {
        ...settings.measurement.thresholds,
        channels: settings.measurement.thresholds.channels.map(swap),
      },
    },
  }
}

/** Remove a channel and every reference to it. */
export function removeChannel(settings: Settings, label: string): Settings {
  return {
    ...settings,
    channels: settings.channels.filter((channel) => channel.label !== label),
    segmentation: {
      ...settings.segmentation,
      inputs: Object.fromEntries(
        Object.entries(settings.segmentation.inputs).filter(([, value]) => value !== label),
      ),
    },
    measurement: {
      ...settings.measurement,
      thresholds: {
        ...settings.measurement.thresholds,
        channels: settings.measurement.thresholds.channels.filter((value) => value !== label),
      },
    },
  }
}

/** Point one model input slot at another channel. */
export function setSegmentationInput(settings: Settings, slot: string, label: string): Settings {
  return {
    ...settings,
    segmentation: { ...settings.segmentation, inputs: { ...settings.segmentation.inputs, [slot]: label } },
  }
}

/**
 * The model's input slots named by the settings; SAM packages take a single
 * "image" input, which is assumed when the settings name none.
 */
export function segmentationSlots(settings: Settings): string[] {
  const slots = Object.keys(settings.segmentation.inputs)
  return slots.length > 0 ? slots : ['image']
}

type Measurement = Settings['measurement']
type Summary = Settings['export']['summaries'][number]

function withMeasurement(settings: Settings, patch: Partial<Measurement>): Settings {
  return { ...settings, measurement: { ...settings.measurement, ...patch } }
}

/**
 * Adds or removes a metric, keeping the library's order (the export's
 * default column order). The last metric stays: settings need one.
 */
export function toggleMetric(settings: Settings, metric: Metric): Settings {
  const { metrics } = settings.measurement
  const on = metrics.includes(metric)
  if (on && metrics.length === 1) return settings
  const next = METRICS.filter((each) => (each === metric ? !on : metrics.includes(each)))
  return withMeasurement(settings, { metrics: next })
}

/**
 * Chooses how thresholds are shared: none, one global value, one per value
 * of a pattern field, or one per image. Turning thresholds on with no
 * channel chosen starts with every measured channel.
 */
export function setThresholdScope(settings: Settings, scope: Measurement['thresholds']['scope'], field?: string): Settings {
  const { thresholds } = settings.measurement
  const channels = scope !== 'none' && thresholds.channels.length === 0 ? measuredChannels(settings) : thresholds.channels
  return withMeasurement(settings, {
    thresholds: { ...thresholds, scope, field: scope === 'field' ? field : undefined, channels },
  })
}

/** Thresholds a channel, or stops thresholding it; channels keep the settings' order. */
export function toggleThresholdChannel(settings: Settings, label: string): Settings {
  const { thresholds } = settings.measurement
  const on = thresholds.channels.includes(label)
  const channels = settings.channels
    .map((channel) => channel.label)
    .filter((each) => (each === label ? !on : thresholds.channels.includes(each)))
  return withMeasurement(settings, { thresholds: { ...thresholds, channels } })
}

/** A new summary sheet with an unused name, grouped by the first image key field. */
export function addSummary(settings: Settings): Settings {
  const names = new Set(settings.export.summaries.map((summary) => summary.name))
  let number = settings.export.summaries.length + 1
  while (names.has(`Summary ${number}`)) number += 1
  const by = settings.inputs.imageKey.slice(0, 1)
  const summary: Summary = { name: `Summary ${number}`, by, weight: 'object' }
  return withSummaries(settings, [...settings.export.summaries, summary])
}

export function updateSummary(settings: Settings, index: number, patch: Partial<Summary>): Settings {
  return withSummaries(
    settings,
    settings.export.summaries.map((summary, at) => (at === index ? { ...summary, ...patch } : summary)),
  )
}

export function removeSummary(settings: Settings, index: number): Settings {
  return withSummaries(
    settings,
    settings.export.summaries.filter((_, at) => at !== index),
  )
}

/** Groups a summary by a field, or stops; fields keep the pattern's order. */
export function toggleSummaryField(settings: Settings, index: number, field: string): Settings {
  const summary = settings.export.summaries[index]
  if (!summary) return settings
  const on = summary.by.includes(field)
  const by = patternFields(settings).filter((each) => (each === field ? !on : summary.by.includes(each)))
  return updateSummary(settings, index, { by })
}

function withSummaries(settings: Settings, summaries: Summary[]): Settings {
  return { ...settings, export: { ...settings.export, summaries } }
}

/**
 * Whether new settings would group the data folder's files differently, so
 * an open project's image list (and image names) would change.
 */
export function changesGrouping(before: Settings, after: Settings): boolean {
  return (
    JSON.stringify(before.inputs) !== JSON.stringify(after.inputs) ||
    JSON.stringify(before.channels) !== JSON.stringify(after.channels)
  )
}

/** Colours offered to new channels, in order; the first one no channel uses yet is taken. */
const NEW_CHANNEL_COLORS = ['#ff5a5a', '#3ddc84', '#4c8dff', '#ffd166', '#c77dff', '#ff9f43', '#2ec4b6', '#d9d9d9']

/**
 * A channel for channel text no rule recognises (as found in the files):
 * matching exactly that text, labelled after it, in an unused colour. Not
 * required, so images without it aren't reported incomplete.
 */
export function addChannelFor(settings: Settings, text: string): Settings {
  const labels = new Set(settings.channels.map((channel) => channel.label))
  // Separators around the text ("_Cy5") aren't part of the name.
  const base = text.replace(/^[\s_.-]+|[\s_.-]+$/g, '') || 'Channel'
  let label = base
  for (let number = 2; labels.has(label); number++) label = `${base} ${number}`
  const used = new Set(settings.channels.map((channel) => channel.color.toLowerCase()))
  const color = NEW_CHANNEL_COLORS.find((candidate) => !used.has(candidate)) ?? '#ffffff'
  const channel = {
    match: `^${escapeRegExp(text)}$`,
    label,
    color,
    visible: true,
    required: false,
    roles: [],
  } satisfies Settings['channels'][number]
  return { ...settings, channels: [...settings.channels, channel] }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

type ObjectClasses = Settings['segmentation']['classes']

function withClasses(settings: Settings, classes: ObjectClasses): Settings {
  return { ...settings, segmentation: { ...settings.segmentation, classes } }
}

/** A new measured class with a free name ("Class 2") and an unused colour. */
export function addClass(settings: Settings): Settings {
  const { classes } = settings.segmentation
  const names = new Set(classes.map((each) => each.name))
  let n = classes.length + 1
  while (names.has(`Class ${n}`)) n++
  const used = new Set(classes.map((each) => each.color.toLowerCase()))
  const color = NEW_CHANNEL_COLORS.find((candidate) => !used.has(candidate)) ?? '#ffffff'
  return withClasses(settings, [...classes, { name: `Class ${n}`, color, measured: true }])
}

export function updateClass(settings: Settings, index: number, patch: Partial<ObjectClasses[number]>): Settings {
  return withClasses(settings, settings.segmentation.classes.map((each, at) => (at === index ? { ...each, ...patch } : each)))
}

/** Removes a class, keeping at least one. */
export function removeClass(settings: Settings, index: number): Settings {
  const { classes } = settings.segmentation
  return classes.length <= 1 ? settings : withClasses(settings, classes.filter((_, at) => at !== index))
}
