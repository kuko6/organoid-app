import { z } from 'zod'
import { issueLines } from '../util/zodIssues'
import { LEFT_OUT_FIELD, sampleFieldNames } from './samples'

// Workflow settings: everything specific to one lab protocol lives here, never
// in code. A template is a saved Settings object; a project copies one at
// creation so later template edits never change finished projects.
//
// Bump SETTINGS_VERSION on any breaking change and add a step to
// migrateSettings() so existing projects and shared template files keep
// opening.
export const SETTINGS_VERSION = 10

const regexString = z.string().refine(
  (source) => {
    try {
      new RegExp(source)
      return true
    } catch {
      return false
    }
  },
  { message: 'Not a valid regular expression' },
)

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour')

const InputsSchema = z.object({
  // "filename" matches the bare name; "relativePath" matches the path below the
  // data folder with "/" separators, so folder-per-well or multi-plate layouts
  // can carry metadata in directory names.
  matchOn: z.enum(['filename', 'relativePath']).default('filename'),
  extensions: z.array(z.string()).default(['.tif', '.tiff']),
  // File filters, regexes tested on the path below the data folder (whatever
  // `matchOn` is, so folders can be filtered too): with any `include` rules a
  // file must match one, and a file matching an `exclude` rule is skipped.
  include: z.array(regexString).default([]),
  exclude: z.array(regexString).default([]),
  // Named groups become metadata fields. A "channel" group means one file per
  // channel; without it each file is one (possibly multichannel) image whose
  // channel names come from the file itself (e.g. OME-XML).
  pattern: regexString,
  // Groups whose values identify one image. Empty = every matched file
  // belongs to a single image.
  imageKey: z.array(z.string()),
  // Display name built from fields, e.g. "{sample}ROI{roi}". Also used for the
  // per-image GeoJSON file name. Defaults to the key values joined by "_".
  imageName: z.string().optional(),
  // Optional header reader for cross-checks and pixel size.
  header: z.enum(['gen5', 'ome']).optional(),
})

const ChannelSchema = z.object({
  // Case-insensitive regex tested against the channel text from the file name
  // (or the embedded channel name). The first matching rule wins.
  match: regexString,
  label: z.string().min(1),
  color: hexColor,
  visible: z.boolean().default(true),
  // Images missing a required channel are reported as incomplete.
  required: z.boolean().default(true),
  roles: z.array(z.enum(['segmentation', 'measure'])).default([]),
})

export const METRICS = [
  'area',
  'mean',
  'median',
  'std',
  'min',
  'max',
  'sum',
  // Pixels below the threshold count as zero; the denominator is all object
  // pixels. This is if-analysis' "score".
  'thresholded_mean',
  'fraction_above',
  'mean_above',
  // Raw-domain metrics, independent of the conversion setting.
  'mean_raw',
  'background_subtracted_mean',
] as const

const SegmentationSchema = z.object({
  model: z.string().min(1),
  // Model input slot -> channel label.
  inputs: z.record(z.string(), z.string()),
  classes: z.array(z.string().min(1)).min(1).default(['Object']),
  // What happens when a new outline overlaps existing ones: clip it so earlier
  // objects keep their pixels, or allow the overlap.
  overlap: z.enum(['clip', 'allow']).default('clip'),
  // "key": prompts only collect until S (napari pattern); "prompt": run the
  // decoder after every prompt.
  segmentOn: z.enum(['key', 'prompt']).default('key'),
  // Gaussian smoothing of a model's mask before its outline is traced, as a
  // sigma in pixels of the model's own mask (segmentation/samPrompts.ts
  // `maskCell`: 7.7 image px on a 1960 px image), so one strength suits every
  // image size. 1 removes the wobble of that grid, which is not detail the
  // model saw; 0 traces the mask exactly.
  smoothing: z.number().min(0).max(4).default(1),
  // "Outline all images" (segmentation/findObjects.ts): which objects it
  // outlines in each image on its own. inputs is its own model input slot ->
  // channel, apart from Auto-outline's above (which the dock switches while
  // people click); settings without it start from Auto-outline's
  // (withFindInputs). "largest" keeps only the largest (one spheroid per
  // well), "all" every one. Pieces under minArea pixels (as the area column
  // counts them) are left alone either way. compare is a second channel where
  // the whole object shows (a nuclear stain): outlines are picked to agree
  // with it too, and marked when they don't; null for none.
  find: z.object({
    inputs: z.record(z.string(), z.string()),
    objects: z.enum(['largest', 'all']).default('all'),
    minArea: z.number().int().min(1).default(5000),
    compare: z.string().min(1).nullable().default(null),
  }),
})

const MeasurementSchema = z.object({
  // imagej-8bit reproduces ImageJ / if-analysis `to_uint8`: each plane is
  // stretched by its own min/max. fixed-8bit divides by 256 for every image.
  conversion: z.enum(['raw', 'imagej-8bit', 'fixed-8bit']).default('raw'),
  metrics: z.array(z.enum(METRICS)).min(1),
  thresholds: z
    .object({
      scope: z.enum(['none', 'global', 'field', 'image']).default('none'),
      field: z.string().optional(),
      channels: z.array(z.string()).default([]),
    })
    .default({ scope: 'none', channels: [] }),
  background: z.enum(['median-outside', 'none']).default('median-outside'),
})

/** The export's first sheet, the measurements table; summaries follow it. */
export const MEASUREMENTS_SHEET = 'Measurements'

const SummarySchema = z.object({
  // Sheet name in the workbook (Excel: at most 31 characters, none of []:*?/\).
  name: z
    .string()
    .min(1)
    .max(31)
    .regex(/^[^[\]:*?/\\]+$/, 'A sheet name cannot contain [ ] : * ? / \\'),
  // Pattern fields the objects are grouped by, e.g. ["sample", "roi"].
  by: z.array(z.string()).min(1),
  // "object": every object counts once in a group's means. "image": each
  // image's mean counts once, so images with many objects don't dominate.
  weight: z.enum(['object', 'image']).default('object'),
})

const ExportSchema = z.object({
  // Column renames, e.g. { "thresholded_mean": "score" } so a template can
  // keep the column names downstream notebooks already expect. Besides
  // fields and metrics: object, channel, threshold, n_images, n_objects.
  columns: z.record(z.string(), z.string()).default({}),
  // Order of the measurements table's columns (names before renaming);
  // unlisted ones follow in the default order.
  columnOrder: z.array(z.string()).default([]),
  // Measurements table columns left out of the export (ids, as in
  // columnOrder). Metrics are left out by removing them from
  // measurement.metrics instead; summaries still see every field.
  hidden: z.array(z.string()).default([]),
  // One workbook sheet each, after the measurements table.
  summaries: z.array(SummarySchema).default([]),
})

// What each image holds, given per value of one pattern field (`key`, e.g.
// the well). Each field adds a field to every image; its values say where
// they apply (`at`: key values, or well ranges like "A1:H6"), and a field
// can start from the well's row letter or column number (`from`) where no
// value is listed. Left-out images are skipped, or still measured with a
// left_out column and kept out of summary sheets unless `inSummaries`.
// See samples.ts.
const SampleFieldSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[^{}]+$/, 'A field name cannot contain { or }'),
  from: z.enum(['row', 'column']).optional(),
  values: z.array(z.object({ value: z.string().min(1), at: z.array(z.string().min(1)) })).default([]),
})

const NO_LEAVE_OUT = { at: [], measure: false, inSummaries: false }

const SamplesSchema = z.object({
  key: z.string().nullable().default(null),
  fields: z.array(SampleFieldSchema).default([]),
  leaveOut: z
    .object({
      at: z.array(z.string().min(1)).default([]),
      measure: z.boolean().default(false),
      inSummaries: z.boolean().default(false),
    })
    .default(NO_LEAVE_OUT),
})

const NavigatorSchema = z.object({
  groupBy: z.string().optional(),
})

const SettingsShape = z.object({
  version: z.literal(SETTINGS_VERSION),
  name: z.string().min(1),
  description: z.string().optional(),
  inputs: InputsSchema,
  channels: z.array(ChannelSchema).min(1),
  segmentation: SegmentationSchema,
  measurement: MeasurementSchema,
  export: ExportSchema.default({ columns: {}, columnOrder: [], hidden: [], summaries: [] }),
  samples: SamplesSchema.default({ key: null, fields: [], leaveOut: NO_LEAVE_OUT }),
  navigator: NavigatorSchema.default({}),
})

/** Column ids a sample field can't take: the export's own columns and the metrics. */
const RESERVED_FIELD_NAMES = new Set<string>(['channel', 'object', 'threshold', 'n_images', 'n_objects', LEFT_OUT_FIELD, ...METRICS])

export type Settings = z.infer<typeof SettingsShape>
export type ChannelSettings = Settings['channels'][number]
export type Metric = (typeof METRICS)[number]

/**
 * Names of the named capture groups in a pattern. Matching the empty string
 * against `(?:pattern)|` always succeeds through the empty branch, and the
 * resulting groups object lists every name (with undefined values).
 */
export function patternGroupNames(pattern: string): string[] {
  const match = new RegExp(`(?:${pattern})|`).exec('')
  return Object.keys(match?.groups ?? {})
}

/** Cross-field checks that a per-field schema cannot express. */
const CurrentSettingsSchema = SettingsShape.superRefine((settings, ctx) => {
  let groups: string[] = []
  try {
    groups = patternGroupNames(settings.inputs.pattern)
  } catch {
    return // The pattern itself already failed validation.
  }
  const patternFields = groups.filter((name) => name !== 'channel')
  // Thresholds, summary sheets and the image list may follow sample fields too.
  const fields = [...patternFields, ...sampleFieldNames(settings.samples)]
  const labels = settings.channels.map((channel) => channel.label)

  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message })

  const { samples } = settings
  if (samples.key !== null && !patternFields.includes(samples.key)) {
    issue(['samples', 'key'], `Pattern has no group named "${samples.key}"`)
  }
  const sampleNames = samples.fields.map((field) => field.name)
  samples.fields.forEach((field, index) => {
    if (sampleNames.indexOf(field.name) !== index) {
      issue(['samples', 'fields', index, 'name'], `Another field is already called "${field.name}"`)
    } else if (groups.includes(field.name)) {
      issue(['samples', 'fields', index, 'name'], `"${field.name}" is already read from the file names`)
    } else if (RESERVED_FIELD_NAMES.has(field.name)) {
      issue(['samples', 'fields', index, 'name'], `"${field.name}" is a column of its own; pick another name`)
    }
    const values = field.values.map((value) => value.value)
    field.values.forEach((value, at) => {
      if (values.indexOf(value.value) !== at) {
        issue(['samples', 'fields', index, 'values', at], `${field.name} has "${value.value}" twice`)
      }
    })
  })

  // Images are identified and named by the file names alone.
  settings.inputs.imageKey.forEach((name, index) => {
    if (!patternFields.includes(name)) {
      issue(['inputs', 'imageKey', index], `Pattern has no group named "${name}"`)
    }
  })
  for (const [index, placeholder] of placeholders(settings.inputs.imageName).entries()) {
    if (!patternFields.includes(placeholder)) {
      issue(['inputs', 'imageName'], `Unknown field "{${placeholder}}" (#${index + 1})`)
    }
  }
  if (new Set(labels).size !== labels.length) {
    issue(['channels'], 'Channel labels must be unique')
  }
  for (const [slot, label] of Object.entries(settings.segmentation.inputs)) {
    if (!labels.includes(label)) {
      issue(['segmentation', 'inputs', slot], `Unknown channel "${label}"`)
    }
  }
  for (const [slot, label] of Object.entries(settings.segmentation.find.inputs)) {
    if (!labels.includes(label)) {
      issue(['segmentation', 'find', 'inputs', slot], `Unknown channel "${label}"`)
    }
  }
  const { compare } = settings.segmentation.find
  if (compare !== null && !labels.includes(compare)) {
    issue(['segmentation', 'find', 'compare'], `Unknown channel "${compare}"`)
  }
  const { thresholds } = settings.measurement
  if (thresholds.scope === 'field' && !fields.includes(thresholds.field ?? '')) {
    issue(['measurement', 'thresholds', 'field'], 'Pick a field for the threshold scope')
  }
  thresholds.channels.forEach((label, index) => {
    if (!labels.includes(label)) {
      issue(['measurement', 'thresholds', 'channels', index], `Unknown channel "${label}"`)
    }
  })
  const groupBy = settings.navigator.groupBy
  if (groupBy !== undefined && !fields.includes(groupBy)) {
    issue(['navigator', 'groupBy'], `Pattern has no group named "${groupBy}"`)
  }
  const sheets = [MEASUREMENTS_SHEET, ...settings.export.summaries.map((summary) => summary.name)]
  settings.export.summaries.forEach((summary, index) => {
    if (sheets.indexOf(summary.name) !== index + 1) {
      issue(['export', 'summaries', index, 'name'], `Another sheet is already called "${summary.name}"`)
    }
    for (const field of summary.by) {
      if (!fields.includes(field)) {
        issue(['export', 'summaries', index, 'by'], `Pattern has no group named "${field}"`)
      }
    }
  })
})

/** Field names referenced as `{name}` in an image-name template. */
export function placeholders(template: string | undefined): string[] {
  if (!template) return []
  return [...template.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1])
}

/**
 * Settings of any supported version, migrated to the current one. Project
 * files embed settings, so they validate through this too.
 */
export const SettingsSchema = z.preprocess((json) => withFindInputs(migrateSettings(json)), CurrentSettingsSchema)

/** Why settings don't validate, one line per issue ("measurement › metrics: …"); empty when they do. */
export function settingsProblems(settings: unknown): string[] {
  const validation = SettingsSchema.safeParse(settings)
  return validation.success ? [] : issueLines(validation.error, 'settings')
}

/** Validate untrusted JSON (a project file or a shared template). */
export function loadSettings(json: unknown): Settings {
  return SettingsSchema.parse(json)
}

/**
 * Brings older settings up to SETTINGS_VERSION, one version at a time.
 * Anything it doesn't recognise passes through for the schema to reject.
 */
function migrateSettings(json: unknown): unknown {
  if (!isRecord(json)) return json
  let settings = json
  if (settings.version === 1) {
    // 2 removed the overlap rule "block" (never enforced); "clip" also keeps objects apart.
    const { segmentation } = settings
    settings = {
      ...settings,
      version: 2,
      segmentation:
        isRecord(segmentation) && segmentation.overlap === 'block' ? { ...segmentation, overlap: 'clip' } : segmentation,
    }
  }
  if (settings.version === 2) {
    // 3 turned each summary from a list of fields into a named sheet.
    const { export: exported } = settings
    const summaries = isRecord(exported) && Array.isArray(exported.summaries) ? exported.summaries : null
    settings = {
      ...settings,
      version: 3,
      export: summaries
        ? {
            ...(exported as Record<string, unknown>),
            summaries: summaries.map((by: unknown) =>
              Array.isArray(by) ? { name: `${by.join(', ')} summary`, by } : by,
            ),
          }
        : exported,
    }
  }
  if (settings.version === 3) {
    // 4 removed export.annotationCoordinates: exports always use pixel edges
    // (QuPath's convention, which if-analysis now reads too).
    const { export: exported } = settings
    let next = exported
    if (isRecord(exported)) {
      const { annotationCoordinates: _removed, ...rest } = exported
      next = rest
    }
    settings = { ...settings, version: 4, export: next }
  }
  if (settings.version === 4) {
    // 5 made include/exclude lists of rules. A single regex was tested on
    // what the pattern sees; rules test the relative path, which ends with
    // the file name, so a filename regex keeps its meaning unless it is
    // anchored with ^ (no shipped template or known project used filters).
    const { inputs } = settings
    const list = (value: unknown) => (typeof value === 'string' ? [value] : value)
    settings = {
      ...settings,
      version: 5,
      inputs: isRecord(inputs) ? { ...inputs, include: list(inputs.include), exclude: list(inputs.exclude) } : inputs,
    }
  }
  if (settings.version === 5) {
    // 6 added export.hidden; its default (nothing hidden) is how 5 exported.
    settings = { ...settings, version: 6 }
  }
  if (settings.version === 6) {
    // 7 measures segmentation.smoothing in the model's mask pixels instead of
    // image px. A px value can't be converted without the images' size: 0
    // (the exact mask) stays, any other strength takes the new default.
    const { segmentation } = settings
    let next = segmentation
    if (isRecord(segmentation) && segmentation.smoothing !== 0) {
      const { smoothing: _px, ...rest } = segmentation
      next = rest
    }
    settings = { ...settings, version: 7, segmentation: next }
  }
  if (settings.version === 7) {
    // 8 added segmentation.find (Outline all images, with an optional
    // channel to compare with); its defaults need nothing from 7.
    settings = { ...settings, version: 8 }
  }
  if (settings.version === 8) {
    // 9 gave Outline all images its own channels (find.inputs); until then it
    // used Auto-outline's, which withFindInputs copies.
    settings = { ...settings, version: 9 }
  }
  if (settings.version === 9) {
    // 10 added samples (fields given per well or other key value, and
    // left-out images); none is how 9 grouped.
    settings = { ...settings, version: 10 }
  }
  return settings
}

/**
 * Outline all images' channels (segmentation.find.inputs) start as
 * Auto-outline's: in settings from before it had its own, and in templates
 * that don't name them. Once saved they are its own.
 */
function withFindInputs(json: unknown): unknown {
  if (!isRecord(json) || !isRecord(json.segmentation)) return json
  const { segmentation } = json
  const find = isRecord(segmentation.find) ? segmentation.find : {}
  if (find.inputs !== undefined) return json
  return { ...json, segmentation: { ...segmentation, find: { ...find, inputs: segmentation.inputs } } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
