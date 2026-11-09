import type { TemplateFit } from '../../core/grouping/detectTemplate'
import type { GroupingResult } from '../../core/grouping/groupFiles'
import { readsChannels } from '../../core/measurement/metrics'
import type { Settings } from '../../core/settings/schema'
import { count, listText } from '../lib/words'
import { CONVERSIONS, METRIC_GROUPS } from '../settings/measurementOptions'

// The one-line summaries the wizard shows: in its footer, one per step, and
// on each starting-point card. Plain words, so a biologist sees at a glance
// what the choices so far add up to.

/** How a template fits the folder, for its card. */
export function fitText(fit: TemplateFit): string {
  if (fit.files === 0) return 'No matching files'
  if (fit.images === 0) return 'No images found'
  const complete = fit.complete === fit.images ? 'all complete' : `${fit.complete} complete`
  const issues = fit.issues > 0 ? `, ${count(fit.issues, 'issue')}` : ''
  return `${count(fit.images, 'image')}, ${complete}${issues}`
}

/** The field cutoffs are set per, when thresholds are per pattern field (and a metric reads channels). */
function scopeField(settings: Settings): string | null {
  const { thresholds, metrics } = settings.measurement
  return readsChannels(metrics) && thresholds.scope === 'field' && thresholds.field ? thresholds.field : null
}

/** Files: the images, and how many values the threshold field has ("12 images from 3 patients"). */
export function filesSummary(result: GroupingResult | null, settings: Settings): string {
  if (!result) return ''
  const parts = [count(result.images.length, 'image')]
  const field = scopeField(settings)
  if (field) {
    const values = new Set(result.images.map((image) => image.fields[field]).filter(Boolean))
    parts.push(count(values.size, field))
  }
  return parts.join(' from ')
}

/** Channels: how many, and which are measured ("4 channels, GFP and TRITC measured"). */
export function channelsSummary(settings: Settings): string {
  const { channels } = settings
  const measured = channels.filter((channel) => channel.roles.includes('measure')).map((channel) => channel.label)
  const parts = [count(channels.length, 'channel')]
  parts.push(measured.length > 0 ? `${listText(measured)} measured` : 'none measured')
  return parts.join(', ')
}

const METRIC_NAMES = new Map(
  METRIC_GROUPS.flatMap((group) => group.metrics).map(({ metric, name }) => [metric, name]),
)

const SCOPE_TEXT: Record<Settings['measurement']['thresholds']['scope'], string> = {
  none: '',
  global: 'one cutoff for all images',
  field: '',
  image: 'a cutoff per image',
}

/** Measurement: the metrics besides area and the cutoff scope ("Thresholded mean (score), a cutoff per patient"). */
export function measurementSummary(settings: Settings): string {
  const names = settings.measurement.metrics
    .filter((metric) => metric !== 'area')
    .map((metric) => METRIC_NAMES.get(metric) ?? metric)
  const metrics = names.length > 0 ? listText(names) : 'Area only'
  const field = scopeField(settings)
  const scope = !readsChannels(settings.measurement.metrics)
    ? ''
    : field
      ? `a cutoff per ${field}`
      : SCOPE_TEXT[settings.measurement.thresholds.scope]
  return scope ? `${metrics}, ${scope}` : metrics
}

/** Project: the image the workspace opens first. */
export function projectSummary(result: GroupingResult | null): string {
  const first = result?.images[0]
  return first ? `Opens ${first.name} when created` : ''
}

/** The Project step's Images row: "12, named like A1ROI1". */
export function imagesText(result: GroupingResult | null): string {
  if (!result || result.images.length === 0) return 'None yet'
  return `${result.images.length}, named like ${result.images[0].name}`
}

const CUTOFF_TEXT: Record<Settings['measurement']['thresholds']['scope'], string> = {
  none: 'without cutoffs',
  global: 'with one cutoff for all images',
  field: '',
  image: 'with a cutoff per image',
}

/**
 * What the project will be, in one paragraph above Create project: "12
 * images from 3 patients. Auto-outline looks at DAPI; GFP and TRITC are
 * measured on ImageJ 8-bit values, with a cutoff per patient."
 */
export function readyText(result: GroupingResult | null, settings: Settings): string {
  const images = filesSummary(result, settings)
  const sentences = images ? [`${images}.`] : []
  const outline = listText([...new Set(Object.values(settings.segmentation.inputs))])
  const measured = settings.channels.filter((channel) => channel.roles.includes('measure')).map((channel) => channel.label)
  const conversion = CONVERSIONS.find((option) => option.value === settings.measurement.conversion)?.name
  const field = scopeField(settings)
  const cutoff = field ? `with a cutoff per ${field}` : CUTOFF_TEXT[settings.measurement.thresholds.scope]
  const measuring = !readsChannels(settings.measurement.metrics)
    ? 'only the area is measured'
    : measured.length > 0
      ? `${listText(measured)} ${measured.length === 1 ? 'is' : 'are'} measured on ${conversion ?? 'converted'} values, ${cutoff}`
      : null
  if (outline) sentences.push(`Auto-outline looks at ${outline}; ${measuring ?? 'no channel is measured'}.`)
  else sentences.push(measuring ? `${measuring[0].toUpperCase()}${measuring.slice(1)}.` : 'No channel is measured.')
  return sentences.join(' ')
}
