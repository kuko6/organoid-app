import type { Layer } from '@deck.gl/core'
import { useMemo, useState } from 'react'
import type { AnnotationObject } from '../../core/annotations/types'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import type { LoadedImage } from '../../core/images/types'
import { measurementDomain } from '../../core/measurement/conversion'
import {
  cutoff,
  describeThresholdKey,
  setThreshold,
  thresholdedChannels,
  thresholdKey,
  thresholdKeys,
} from '../../core/measurement/thresholds'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ProjectPatch } from '../../core/protocol'
import { measuredChannels } from '../../core/settings/channelRules'
import type { ChannelView } from './channelDisplay'
import type { ThresholdEditor } from './MeasurementPanel'
import type { Metric } from '../../core/settings/schema'
import { defaultScoreMetric, objectScores, scoreMetrics, type ObjectScores } from './objectScores'
import { useImageMeasurement } from './useImageMeasurement'
import { useThresholdHighlight } from './useThresholdHighlight'

const NO_OBJECTS: readonly AnnotationObject[] = []

/**
 * The measurement panel's state: open or closed, the threshold being
 * previewed, the open image's measurement and scores, and threshold edits
 * (saved with the project file). Measures only while the panel is open.
 */
export function useMeasurementPanel(args: {
  projectDir: string
  file: ProjectFile
  update: (patch: (file: ProjectFile) => ProjectPatch) => void
  images: readonly GroupedImage[]
  /** The shown image and its channels as displayed. */
  image: LoadedImage | null
  channels: readonly ChannelView[]
  /** The image's committed objects; null until its annotations are ready. */
  objects: readonly AnnotationObject[] | null
}) {
  const { projectDir, file, update, images, image, channels, objects } = args
  const { settings, thresholds } = file
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [chosenMetric, setMetric] = useState<Metric | null>(null)
  const metric =
    chosenMetric && settings.measurement.metrics.includes(chosenMetric) ? chosenMetric : defaultScoreMetric(settings)

  const grouped = image ? (images.find((candidate) => candidate.id === image.id) ?? null) : null
  const { measurement, error } = useImageMeasurement({
    projectDir,
    imageId: objects && grouped ? grouped.id : null,
    objects: objects ?? NO_OBJECTS,
    enabled: open,
  })

  const cutoffs = useMemo(
    () =>
      grouped
        ? Object.fromEntries(measuredChannels(settings).map((channel) => [channel, cutoff(settings, thresholds, grouped, channel) ?? 0]))
        : {},
    [settings, thresholds, grouped],
  )
  const scores = useMemo<ObjectScores | null>(
    () => (measurement ? objectScores(measurement, settings, cutoffs, metric) : null),
    [measurement, settings, cutoffs, metric],
  )

  const key = grouped ? thresholdKey(settings, grouped) : null
  const thresholded = thresholdedChannels(settings)
  const editor: ThresholdEditor | null =
    image && key !== null && thresholded.length > 0
      ? {
          key,
          description: describeThresholdKey(settings, key),
          keys: thresholdKeys(settings, images).map((each) => ({ key: each, description: describeThresholdKey(settings, each) })),
          values: thresholds,
          channels: thresholded.flatMap((label) => {
            const plane = image.channels.find((candidate) => candidate.label === label)
            const view = channels.find((candidate) => candidate.label === label)
            if (!plane || !view) return []
            return [{ label, color: view.color, domain: measurementDomain(settings.measurement.conversion, plane.data, plane.range) }]
          }),
          onChange: (scope, channel, value) =>
            update((current) => ({ thresholds: setThreshold(current.thresholds, scope, channel, value) })),
          preview,
          onPreview: setPreview,
        }
      : null

  const previewed = open && preview !== null && thresholded.includes(preview) ? preview : null
  const layers: Layer[] = useThresholdHighlight({
    image,
    preview: previewed
      ? {
          channel: previewed,
          cutoff: cutoffs[previewed] ?? 0,
          color: channels.find((candidate) => candidate.label === previewed)?.color ?? '#ffffff',
        }
      : null,
    conversion: settings.measurement.conversion,
  })

  return {
    open,
    toggle: () => setOpen((current) => !current),
    close: () => setOpen(false),
    panel: { thresholds: editor, scores, metrics: scoreMetrics(settings), onMetricChange: setMetric, error },
    layers,
  }
}
