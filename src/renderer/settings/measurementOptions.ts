import type { Conversion } from '../../core/measurement/conversion'
import type { Metric, Settings } from '../../core/settings/schema'

// What the measurement step offers, in words for the biologists choosing:
// what each option does to their numbers, not how it is computed.

export const CONVERSIONS: readonly { value: Conversion; name: string; summary: string; description: string }[] = [
  {
    value: 'imagej-8bit',
    name: 'ImageJ 8-bit',
    summary: "Each image is stretched like ImageJ's 8-bit conversion, so scores match analyses done in ImageJ.",
    description:
      "Each channel of each image is stretched from its darkest to its brightest pixel into 0-255, like ImageJ's " +
      "8-bit conversion. A threshold then means the same share of every image's range, not the same brightness.",
  },
  {
    value: 'fixed-8bit',
    name: 'Fixed 8-bit',
    summary: 'The same conversion for every image, so values compare between images.',
    description:
      '16-bit values are divided by 256, the same way for every image, so values compare between images. ' +
      '8-bit images stay as they are.',
  },
  {
    value: 'raw',
    name: 'Raw values',
    summary: 'The values stored in the files, unchanged.',
    description: 'The values stored in the files, unchanged.',
  },
]

export type MetricGroup = { name: string; note?: string; metrics: { metric: Metric; name: string; description: string }[] }

/** Every metric of the library (METRICS), grouped as the step lists them. */
export const METRIC_GROUPS: readonly MetricGroup[] = [
  {
    name: 'Basic',
    metrics: [
      { metric: 'area', name: 'Area', description: 'Number of pixels in the object.' },
      { metric: 'mean', name: 'Mean', description: "Average value of the object's pixels." },
      { metric: 'median', name: 'Median', description: "Middle value of the object's pixels." },
      { metric: 'std', name: 'Standard deviation', description: 'How much the pixel values vary within the object.' },
      { metric: 'min', name: 'Minimum', description: 'Darkest pixel of the object.' },
      { metric: 'max', name: 'Maximum', description: 'Brightest pixel of the object.' },
      { metric: 'sum', name: 'Sum', description: 'All pixel values added up (integrated intensity).' },
    ],
  },
  {
    name: 'With a threshold',
    note: "Pixels at or above the channel's threshold count as signal. You set thresholds in the workspace.",
    metrics: [
      {
        metric: 'thresholded_mean',
        name: 'Thresholded mean (score)',
        description: 'Pixels below the threshold count as 0, then the average over the whole object.',
      },
      {
        metric: 'fraction_above',
        name: 'Fraction above threshold',
        description: "Share of the object's pixels at or above the threshold, from 0 to 1.",
      },
      {
        metric: 'mean_above',
        name: 'Mean above threshold',
        description: 'Average of only the pixels at or above the threshold.',
      },
    ],
  },
  {
    name: 'Raw values',
    note: 'These ignore the conversion and use the values stored in the files.',
    metrics: [
      { metric: 'mean_raw', name: 'Raw mean', description: 'Average of the stored pixel values.' },
      {
        metric: 'background_subtracted_mean',
        name: 'Background-subtracted mean',
        description: "Raw mean minus the image's background: the median of all pixels outside the objects.",
      },
    ],
  },
]

/** Plain names for the export's built-in columns (fields are named by the pattern). */
export const COLUMN_DESCRIPTIONS: Readonly<Record<string, string>> = {
  object: 'Object number within its image',
  channel: 'Channel of the row',
  threshold: 'Threshold used for the row',
  n_images: 'Images in a summary row',
  n_objects: 'Objects in a summary row',
}

/** What a threshold scope means for the person setting cutoffs ("One cutoff for" in the Measurement step). */
export function scopeHint(scope: Settings['measurement']['thresholds']['scope'], field?: string): string {
  switch (scope) {
    case 'none':
      return 'No cutoffs: measurements that need one count every pixel as signal.'
    case 'global':
      return 'One cutoff per channel for every image. You set it in the workspace while you outline.'
    case 'field':
      return `One cutoff per ${field ?? 'field'} and channel. You set the cutoffs in the workspace while you outline.`
    case 'image':
      return 'Each image gets its own cutoffs. You set them in the workspace while you outline.'
  }
}
