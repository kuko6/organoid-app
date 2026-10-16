import { describe, expect, it } from 'vitest'
import { rankTemplates } from '../grouping/detectTemplate'
import { channelMatcher } from './channelRules'
import { columnName, duplicateColumnNames, measurementColumnIds, moveColumn, placeColumn, renameColumn } from './columns'
import {
  addChannelFor,
  addSummary,
  changesGrouping,
  removeChannel,
  removeSummary,
  renameChannel,
  segmentationSlots,
  setSegmentationInput,
  setThresholdScope,
  toggleMetric,
  toggleSummaryField,
  toggleThresholdChannel,
  updateSummary,
} from './edit'
import { SettingsSchema } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'

const [lab] = BUILT_IN_TEMPLATES

describe('channel edits keep settings valid', () => {
  it('renames a channel and its model and threshold references', () => {
    const renamed = renameChannel(lab, 'GFP', 'Green')
    expect(renamed.measurement.thresholds.channels).toEqual(['Green', 'TRITC'])
    expect(SettingsSchema.safeParse(renamed).success).toBe(true)

    const nuclei = renameChannel(lab, 'DAPI', 'Nuclei')
    expect(nuclei.segmentation.inputs).toEqual({ image: 'Nuclei' })
    expect(SettingsSchema.safeParse(nuclei).success).toBe(true)
  })

  it('removes a channel and its references', () => {
    const removed = removeChannel(lab, 'TRITC')
    expect(removed.channels.map((channel) => channel.label)).toEqual(['BF', 'DAPI', 'GFP'])
    expect(removed.measurement.thresholds.channels).toEqual(['GFP'])
    expect(SettingsSchema.safeParse(removed).success).toBe(true)
  })
})

describe('segmentation inputs', () => {
  it('points a model slot at another channel, keeping the settings valid', () => {
    const brightfield = setSegmentationInput(lab, 'image', 'BF')
    expect(brightfield.segmentation.inputs).toEqual({ image: 'BF' })
    expect(SettingsSchema.safeParse(brightfield).success).toBe(true)
    expect(SettingsSchema.safeParse(setSegmentationInput(lab, 'image', 'Nope')).success).toBe(false)
  })

  it('assumes a single "image" slot when the settings name none', () => {
    expect(segmentationSlots(lab)).toEqual(['image'])
    expect(segmentationSlots({ ...lab, segmentation: { ...lab.segmentation, inputs: {} } })).toEqual(['image'])
  })
})

describe('rankTemplates', () => {
  it('puts the template that explains the folder first', () => {
    const gen5 = ['DAPI', 'GFP', 'TRITC'].map(
      (channel, index) => `A1ROI1_-2_${index + 2}_1_ZProj[Confocal ${channel}]_001.tif`,
    )
    expect(rankTemplates(gen5, BUILT_IN_TEMPLATES)[0].template.name).toBe('Lab organoids (Gen5)')

    const generic = ['well1_DAPI.tif', 'well1_GFP.tif', 'well2_DAPI.tif', 'well2_GFP.tif']
    expect(rankTemplates(generic, BUILT_IN_TEMPLATES)[0].template.name).toBe('One file per channel')

    const ome = ['a.ome.tif', 'b.ome.tiff']
    expect(rankTemplates(ome, BUILT_IN_TEMPLATES)[0].template.name).toBe('OME-TIFF multichannel')
  })
})

describe('measurement edits keep settings valid', () => {
  const valid = (settings: typeof lab) => expect(SettingsSchema.safeParse(settings).success).toBe(true)

  it('adds metrics in the library order and keeps the last one', () => {
    const more = toggleMetric(toggleMetric(lab, 'mean_raw'), 'area')
    expect(more.measurement.metrics).toEqual(['area', 'thresholded_mean', 'mean_raw'])
    valid(more)
    expect(toggleMetric(lab, 'thresholded_mean')).toBe(lab)
  })

  it('switches the threshold scope, starting with every measured channel', () => {
    const none = setThresholdScope(lab, 'none')
    expect(none.measurement.thresholds).toEqual({ scope: 'none', field: undefined, channels: ['GFP', 'TRITC'] })
    const global = setThresholdScope({ ...none, measurement: { ...none.measurement, thresholds: { scope: 'none', channels: [] } } }, 'global')
    expect(global.measurement.thresholds.channels).toEqual(['GFP', 'TRITC'])
    expect(setThresholdScope(lab, 'field', 'sample').measurement.thresholds.field).toBe('sample')
    expect(toggleThresholdChannel(toggleThresholdChannel(lab, 'GFP'), 'GFP').measurement.thresholds.channels).toEqual(['GFP', 'TRITC'])
    valid(global)
  })

  it('adds, edits and removes summary sheets', () => {
    const added = addSummary(lab)
    expect(added.export.summaries.at(-1)).toEqual({ name: 'Summary 4', by: ['sample'], weight: 'object' })
    const grouped = toggleSummaryField(toggleSummaryField(added, 3, 'patient'), 3, 'treatment')
    expect(grouped.export.summaries[3].by).toEqual(['sample', 'treatment', 'patient'])
    valid(grouped)
    expect(removeSummary(grouped, 3).export.summaries).toEqual(lab.export.summaries)
    expect(SettingsSchema.safeParse(updateSummary(added, 3, { name: 'ROI summary' })).success).toBe(false)
  })
})

describe('export columns', () => {
  it('lays out, renames and reorders the measurements table', () => {
    expect(measurementColumnIds(lab)).toEqual(['sample', 'roi', 'object', 'channel', 'thresholded_mean', 'patient', 'treatment', 'threshold'])
    const renamed = renameColumn(lab, 'channel', 'stain')
    expect(columnName(renamed, 'channel')).toBe('stain')
    expect(renameColumn(renamed, 'channel', ' ').export.columns.channel).toBeUndefined()
    const moved = moveColumn(lab, 'channel', -1)
    expect(measurementColumnIds(moved).slice(0, 4)).toEqual(['sample', 'roi', 'channel', 'object'])
    expect(moveColumn(lab, 'sample', -1)).toBe(lab)
    // New metrics follow the stored order.
    expect(measurementColumnIds(toggleMetric(moved, 'area')).at(-1)).toBe('area')
  })

  it('places a dragged column before another one, or last', () => {
    expect(measurementColumnIds(placeColumn(lab, 'threshold', 'object')).slice(0, 4)).toEqual(['sample', 'roi', 'threshold', 'object'])
    expect(measurementColumnIds(placeColumn(lab, 'sample', null)).at(-1)).toBe('sample')
    expect(placeColumn(lab, 'roi', 'object')).toBe(lab)
    expect(placeColumn(lab, 'object', 'object')).toBe(lab)
    expect(placeColumn(lab, 'nope', null)).toBe(lab)
  })

  it('finds names used twice', () => {
    expect(duplicateColumnNames(lab)).toEqual([])
    expect(duplicateColumnNames(renameColumn(lab, 'patient', 'sample'))).toEqual(['sample'])
  })
})

describe('grouping changes', () => {
  it('tells settings that regroup the files from those that only measure differently', () => {
    expect(changesGrouping(lab, toggleMetric(lab, 'area'))).toBe(false)
    expect(changesGrouping(lab, renameChannel(lab, 'GFP', 'Green'))).toBe(true)
    expect(changesGrouping(lab, { ...lab, inputs: { ...lab.inputs, include: ['ZProj'] } })).toBe(true)
  })
})

describe('channels from the files', () => {
  it('adds a rule for unrecognised channel text, matching exactly it', () => {
    const added = addChannelFor(lab, 'Cy5 (far red)')
    const channel = added.channels.at(-1)
    expect(channel).toEqual({ match: '^Cy5 \\(far red\\)$', label: 'Cy5 (far red)', color: '#ffd166', visible: true, required: false, roles: [] })
    expect(channelMatcher(added.channels)('cy5 (far red)')?.label).toBe(channel?.label)
    expect(SettingsSchema.safeParse(added).success).toBe(true)
  })

  it('keeps labels unique', () => {
    expect(addChannelFor(lab, '_GFP').channels.at(-1)?.label).toBe('GFP 2')
  })
})
