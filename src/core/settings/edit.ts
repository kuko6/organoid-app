import type { Settings } from './schema'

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
