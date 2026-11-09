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
  thresholdKeyLabel,
  thresholdKeys,
  thresholdScopeName,
} from '../../core/measurement/thresholds'
import { hexToRgb, rgbToCss } from '../lib/color'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ProjectPatch } from '../../core/protocol'
import { measuredChannels } from '../../core/settings/channelRules'
import { rowsPerChannel } from '../../core/settings/columns'
import type { ChannelView } from '../workspace/channelDisplay'
import type { ThresholdChannel, ThresholdEditor } from './ThresholdPanel'
import { highlightColor } from './thresholdHighlight'
import { mergeValues, planeValues } from './valueHistogram'
import type { Metric } from '../../core/settings/schema'
import { defaultScoreMetric, objectScores, scoreMetrics, type ObjectScores } from './objectScores'
import { useImageMeasurement } from './useImageMeasurement'
import { useThresholdHighlight } from './useThresholdHighlight'

const NO_OBJECTS: readonly AnnotationObject[] = []

/**
 * The Thresholds and Measurements panels' state: which are open, the channel
 * being thresholded (its histogram and highlight), the open image's
 * measurement and scores, and threshold edits (saved with the project file).
 * Measures only while either panel is open, and counts a channel's values and
 * highlights them only while Thresholds is.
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
  /** The image's selected object (shared with the annotation tools): its own histogram line. */
  selectedObject: string | null
  onSelectObject: (id: string | null) => void
}) {
  const { projectDir, file, update, images, image, channels, objects, selectedObject, onSelectObject } = args
  const { settings, thresholds } = file
  // Without a channel to cut off (area only, or no cutoffs) there is no Thresholds panel.
  const thresholdsAvailable = rowsPerChannel(settings) && thresholdedChannels(settings).length > 0
  const [thresholdsChosen, setThresholdsOpen] = useState(false)
  const thresholdsOpen = thresholdsChosen && thresholdsAvailable
  const [measurementsOpen, setMeasurementsOpen] = useState(false)
  const open = thresholdsOpen || measurementsOpen
  const [chosenChannel, setChannel] = useState<string | null>(null)
  const [highlight, setHighlight] = useState(true)
  const [log, setLog] = useState(false)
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

  // Undefined where the open image's scope value has no threshold yet: scores show "–" there.
  const cutoffs = useMemo<Record<string, number | undefined>>(
    () =>
      grouped
        ? Object.fromEntries(measuredChannels(settings).map((channel) => [channel, cutoff(settings, thresholds, grouped, channel)]))
        : {},
    [settings, thresholds, grouped],
  )
  const scores = useMemo<ObjectScores | null>(
    () => (measurement ? objectScores(measurement, settings, cutoffs, metric) : null),
    [measurement, settings, cutoffs, metric],
  )

  const key = grouped ? thresholdKey(settings, grouped) : null
  const { conversion } = settings.measurement
  const editorChannels = useMemo<ThresholdChannel[]>(
    () =>
      image
        ? thresholdedChannels(settings).flatMap((label) => {
            const plane = image.channels.find((candidate) => candidate.label === label)
            const view = channels.find((candidate) => candidate.label === label)
            if (!plane || !view) return []
            return [
              {
                label,
                color: view.color,
                highlight: rgbToCss(highlightColor(hexToRgb(view.color))),
                domain: measurementDomain(conversion, plane.data, plane.range),
              },
            ]
          })
        : [],
    [image, channels, settings, conversion],
  )
  const selected = editorChannels.find((channel) => channel.label === chosenChannel) ?? editorChannels[0] ?? null
  const selectedLabel = selected?.label ?? null

  // The selected channel's values, counted once per image and channel.
  const plane = thresholdsOpen && image ? image.channels.find((candidate) => candidate.label === selectedLabel) : undefined
  const imageValues = useMemo(() => (plane ? planeValues(plane, conversion) : null), [plane, conversion])
  // The objects' line: the selected object's values, else every object's together.
  const objectValues = useMemo(() => {
    if (!measurement || !selectedLabel || measurement.objects.length === 0) return null
    const at = measurement.objects.findIndex((object) => object.id === selectedObject)
    if (at >= 0) return { number: at + 1, values: measurement.objects[at].channels[selectedLabel]?.histogram ?? [] }
    return { number: null, values: mergeValues(measurement.objects.map((object) => object.channels[selectedLabel]?.histogram ?? [])) }
  }, [measurement, selectedObject, selectedLabel])
  const histogram = useMemo(
    () => (imageValues ? { image: imageValues, objects: objectValues } : null),
    [imageValues, objectValues],
  )

  const editor: ThresholdEditor | null =
    key !== null && selected
      ? {
          key,
          description: describeThresholdKey(settings, key),
          scopeName: thresholdScopeName(settings),
          keys: thresholdKeys(settings, images).map((each) => ({
            key: each,
            label: thresholdKeyLabel(settings, each),
            description: describeThresholdKey(settings, each),
          })),
          values: thresholds,
          channels: editorChannels,
          onChange: (scope, channel, value) =>
            update((current) => ({ thresholds: setThreshold(current.thresholds, scope, channel, value) })),
          selected,
          onSelect: setChannel,
          histogram,
          highlight,
          onHighlight: setHighlight,
          log,
          onLog: setLog,
        }
      : null

  const layers: Layer[] = useThresholdHighlight({
    image,
    preview:
      thresholdsOpen && highlight && selected
        ? { channel: selected.label, cutoff: cutoffs[selected.label] ?? 0, color: selected.color }
        : null,
    conversion,
  })

  return {
    toggles: {
      thresholds: {
        open: thresholdsOpen,
        available: thresholdsAvailable,
        toggle: () => {
          if (thresholdsAvailable) setThresholdsOpen(!thresholdsOpen)
        },
      },
      measurements: { open: measurementsOpen, toggle: () => setMeasurementsOpen((current) => !current) },
    },
    /** The open image's scope value in words ("patient 5"), for the Thresholds toggle. */
    scopeDescription: key !== null ? describeThresholdKey(settings, key) : null,
    open,
    /** The Thresholds panel's editor while it is open (null until the image's values are ready). */
    thresholds: thresholdsOpen ? editor : null,
    /** The Measurements panel while it is open. */
    measurements: measurementsOpen
      ? {
          imageName: grouped?.name ?? null,
          scores,
          metrics: scoreMetrics(settings),
          onMetricChange: setMetric,
          selectedObject,
          onSelectObject,
          error,
          scopeDescription: key !== null ? describeThresholdKey(settings, key) : null,
          // "Set threshold…": the Thresholds panel, on that channel.
          onSetThreshold: (channel: string) => {
            setChannel(channel)
            setThresholdsOpen(true)
          },
        }
      : null,
    /** Why the open image couldn't be measured; both panels say so. */
    measurementError: error,
    layers,
  }
}
