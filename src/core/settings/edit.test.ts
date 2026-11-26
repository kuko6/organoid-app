import { describe, expect, it } from 'vitest'
import { rankTemplates } from '../grouping/detectTemplate'
import { channelMatcher } from './channelRules'
import {
  columnName,
  duplicateColumnNames,
  hiddenColumnIds,
  hiddenRowKeys,
  hideColumn,
  measurementColumnIds,
  moveColumn,
  placeColumn,
  renameColumn,
  rowsPerChannel,
  showColumn,
} from './columns'
import {
  addChannelFor,
  addSummary,
  changesGrouping,
  fieldsOf,
  removeChannel,
  removeSummary,
  renameChannel,
  segmentationSlots,
  setPattern,
  setFindInput,
  setSegmentationInput,
  setThresholdScope,
  toggleMetric,
  toggleSummaryField,
  toggleThresholdChannel,
  updateSummary,
} from './edit'
import { NO_SAMPLES } from './samples'
import { SettingsSchema, type Settings } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'

const [lab] = BUILT_IN_TEMPLATES

const withCompare = (compare: string) => ({
  ...lab,
  segmentation: { ...lab.segmentation, find: { ...lab.segmentation.find, compare } },
})

describe('channel edits keep settings valid', () => {
  it('renames a channel and its model and threshold references', () => {
    const renamed = renameChannel(lab, 'GFP', 'Green')
    expect(renamed.measurement.thresholds.channels).toEqual(['Green', 'TRITC'])
    expect(SettingsSchema.safeParse(renamed).success).toBe(true)

    const nuclei = renameChannel(lab, 'DAPI', 'Nuclei')
    expect(nuclei.segmentation.inputs).toEqual({ image: 'Nuclei' })
    expect(nuclei.segmentation.find.inputs).toEqual({ image: 'Nuclei' })
    expect(SettingsSchema.safeParse(nuclei).success).toBe(true)

    const compared = withCompare('DAPI')
    expect(renameChannel(compared, 'DAPI', 'Nuclei').segmentation.find.compare).toBe('Nuclei')
    expect(renameChannel(compared, 'GFP', 'Green').segmentation.find.compare).toBe('DAPI')
  })

  it('removes a channel and its references', () => {
    const removed = removeChannel(lab, 'TRITC')
    expect(removed.channels.map((channel) => channel.label)).toEqual(['BF', 'DAPI', 'GFP'])
    expect(removed.measurement.thresholds.channels).toEqual(['GFP'])
    expect(SettingsSchema.safeParse(removed).success).toBe(true)

    expect(removeChannel(withCompare('TRITC'), 'TRITC').segmentation.find.compare).toBeNull()
    expect(removeChannel(withCompare('DAPI'), 'TRITC').segmentation.find.compare).toBe('DAPI')
    expect(removeChannel(lab, 'DAPI').segmentation.find.inputs).toEqual({})
  })
})

describe('segmentation inputs', () => {
  it('points a model slot at another channel, keeping the settings valid', () => {
    const brightfield = setSegmentationInput(lab, 'image', 'BF')
    expect(brightfield.segmentation.inputs).toEqual({ image: 'BF' })
    expect(SettingsSchema.safeParse(brightfield).success).toBe(true)
    expect(SettingsSchema.safeParse(setSegmentationInput(lab, 'image', 'Nope')).success).toBe(false)
  })

  it("points Outline all images' slot at another channel without changing Auto-outline's", () => {
    const brightfield = setFindInput(withCompare('BF'), 'image', 'BF')
    expect(brightfield.segmentation.find.inputs).toEqual({ image: 'BF' })
    expect(brightfield.segmentation.inputs).toEqual({ image: 'DAPI' })
    // It would only compare BF with itself.
    expect(brightfield.segmentation.find.compare).toBeNull()
    expect(setFindInput(withCompare('DAPI'), 'image', 'BF').segmentation.find.compare).toBe('DAPI')
    expect(SettingsSchema.safeParse(setFindInput(lab, 'image', 'Nope')).success).toBe(false)
    // And the dock's switch leaves Outline all images alone.
    expect(setSegmentationInput(brightfield, 'image', 'GFP').segmentation.find.inputs).toEqual({ image: 'BF' })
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
    expect(rankTemplates(gen5, BUILT_IN_TEMPLATES)[0].template.name).toBe('Gen5')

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
    expect(setThresholdScope(lab, 'field', 'well').measurement.thresholds.field).toBe('well')
    expect(toggleThresholdChannel(toggleThresholdChannel(lab, 'GFP'), 'GFP').measurement.thresholds.channels).toEqual(['GFP', 'TRITC'])
    valid(global)
  })

  it('adds, edits and removes summary sheets', () => {
    const added = addSummary(lab)
    expect(added.export.summaries.at(-1)).toEqual({ name: 'Summary 4', by: ['well'], weight: 'object' })
    const grouped = toggleSummaryField(toggleSummaryField(added, 3, 'patient'), 3, 'treatment')
    expect(grouped.export.summaries[3].by).toEqual(['well', 'treatment', 'patient'])
    valid(grouped)
    expect(removeSummary(grouped, 3).export.summaries).toEqual(lab.export.summaries)
    expect(SettingsSchema.safeParse(updateSummary(added, 3, { name: 'ROI summary' })).success).toBe(false)
  })
})

describe('export columns', () => {
  it('lays out, renames and reorders the measurements table', () => {
    expect(measurementColumnIds(lab)).toEqual(['well', 'roi', 'object', 'channel', 'thresholded_mean', 'patient', 'treatment', 'threshold'])
    const renamed = renameColumn(lab, 'channel', 'stain')
    expect(columnName(renamed, 'channel')).toBe('stain')
    expect(renameColumn(renamed, 'channel', ' ').export.columns.channel).toBeUndefined()
    // The object's number exports as object_id unless renamed; typing that name back drops the rename.
    expect(columnName(lab, 'object')).toBe('object_id')
    expect(columnName(renameColumn(lab, 'object', 'spheroid'), 'object')).toBe('spheroid')
    expect(renameColumn(lab, 'object', 'object_id').export.columns.object).toBeUndefined()
    const moved = moveColumn(lab, 'channel', -1)
    expect(measurementColumnIds(moved).slice(0, 4)).toEqual(['well', 'roi', 'channel', 'object'])
    expect(moveColumn(lab, 'well', -1)).toBe(lab)
    // New metrics follow the stored order.
    expect(measurementColumnIds(toggleMetric(moved, 'area')).at(-1)).toBe('area')
  })

  it('places a dragged column before another one, or last', () => {
    expect(measurementColumnIds(placeColumn(lab, 'threshold', 'object')).slice(0, 4)).toEqual(['well', 'roi', 'threshold', 'object'])
    expect(measurementColumnIds(placeColumn(lab, 'well', null)).at(-1)).toBe('well')
    expect(placeColumn(lab, 'roi', 'object')).toBe(lab)
    expect(placeColumn(lab, 'object', 'object')).toBe(lab)
    expect(placeColumn(lab, 'nope', null)).toBe(lab)
  })

  it('removes any column but a metric, and shows it again where it was', () => {
    const hidden = hideColumn(lab, 'patient')
    expect(measurementColumnIds(hidden)).toEqual(['well', 'roi', 'object', 'channel', 'thresholded_mean', 'treatment', 'threshold'])
    expect(hiddenColumnIds(hidden)).toEqual(['patient'])
    expect(SettingsSchema.safeParse(hidden).success).toBe(true)
    // Metrics leave through toggleMetric, so nothing measures them.
    expect(hideColumn(lab, 'thresholded_mean')).toBe(lab)
    expect(hideColumn(hidden, 'patient')).toBe(hidden)
    // Moves skip hidden columns and keep their place for when they come back.
    const moved = moveColumn(hidden, 'treatment', -1)
    expect(measurementColumnIds(moved).slice(4, 6)).toEqual(['treatment', 'thresholded_mean'])
    expect(measurementColumnIds(showColumn(moved, 'patient'))).toEqual([
      'well', 'roi', 'object', 'channel', 'treatment', 'patient', 'thresholded_mean', 'threshold',
    ])
    expect(placeColumn(hidden, 'patient', null)).toBe(hidden)
    expect(placeColumn(hidden, 'well', 'patient')).toBe(hidden)
    expect(showColumn(lab, 'patient')).toBe(lab)
  })

  it('drops the channel and threshold columns when only the area is measured', () => {
    const area = toggleMetric(toggleMetric(lab, 'area'), 'thresholded_mean')
    expect(measurementColumnIds(area)).toEqual(['well', 'roi', 'object', 'patient', 'treatment', 'area'])
    expect(rowsPerChannel(area)).toBe(false)
    expect(rowsPerChannel(lab)).toBe(true)
    expect(hiddenRowKeys(hideColumn(area, 'channel'))).toEqual([])
  })

  it('warns when removed columns are the ones that tell rows apart', () => {
    expect(hiddenRowKeys(hideColumn(lab, 'patient'))).toEqual([])
    expect(hiddenRowKeys(hideColumn(hideColumn(lab, 'channel'), 'roi'))).toEqual(['roi', 'channel'])
  })

  it('ignores removed columns when looking for names used twice in the measurements table', () => {
    expect(duplicateColumnNames(hideColumn(renameColumn(lab, 'threshold', 'sample'), 'threshold'))).toEqual([])
    // Summaries still carry a removed field, so its name must stay distinct.
    expect(duplicateColumnNames(hideColumn(renameColumn(lab, 'patient', 'sample'), 'patient'))).toEqual(['sample'])
  })

  it('finds names used twice', () => {
    expect(duplicateColumnNames(lab)).toEqual([])
    expect(duplicateColumnNames(renameColumn(lab, 'patient', 'sample'))).toEqual(['sample'])
  })
})

describe('pattern edits', () => {
  // Treatment and patient read from the file names, as Gen5 did before samples.
  const pattern = '^(?<sample>(?<treatment>[A-Za-z]+)(?<patient>\\d+))(?<roi>ROI\\d+)(?<channel>.+?)(?:\\.tiff?)?$'
  const legacy: Settings = {
    ...lab,
    inputs: { ...lab.inputs, pattern, imageKey: ['sample', 'roi'], imageName: '{sample}{roi}' },
    export: {
      ...lab.export,
      columns: {},
      columnOrder: ['sample', 'roi', 'object', 'channel', 'thresholded_mean', 'patient', 'treatment', 'threshold'],
      summaries: [{ name: 'Sample summary', by: ['sample'], weight: 'object' }],
    },
    samples: NO_SAMPLES,
    navigator: { groupBy: 'sample' },
  }
  const renamed = pattern.replace('<treatment>', '<row>').replace('<patient>', '<column>')

  it('starts from valid settings', () => {
    expect(SettingsSchema.safeParse(legacy).success).toBe(true)
  })

  it('follows fields renamed in the pattern everywhere they are used', () => {
    const settings = setThresholdScope(legacy, 'field', 'patient')
    const next = setPattern(settings, renamed, fieldsOf(pattern)!)
    expect(SettingsSchema.safeParse(next).success).toBe(true)
    expect(next.measurement.thresholds).toMatchObject({ scope: 'field', field: 'column' })
    expect(next.export.columnOrder).toContain('row')
    expect(next.export.columnOrder).not.toContain('treatment')
  })

  it('follows a name typed over letter by letter, through patterns that cannot be read', () => {
    let settings = setThresholdScope(legacy, 'field', 'patient')
    let before = fieldsOf(pattern)!
    for (const step of ['<patien>', '<p>', '<>', '<c>', '<column>']) {
      const next = pattern.replace('<patient>', step)
      settings = setPattern(settings, next, fieldsOf(settings.inputs.pattern) ?? before)
      before = fieldsOf(next) ?? before
    }
    expect(settings.inputs.pattern).toBe(pattern.replace('<patient>', '<column>'))
    expect(settings.measurement.thresholds.field).toBe('column')
  })

  it('drops references to fields that are gone', () => {
    const keyed = { ...legacy, inputs: { ...legacy.inputs, imageKey: ['sample', 'treatment', 'roi'] } }
    const withSummary = { ...keyed, export: { ...keyed.export, summaries: [{ name: 'Per patient', by: ['patient'], weight: 'object' as const }] } }
    const gone = pattern.replace('(?<treatment>[A-Za-z]+)(?<patient>\\d+)', '[A-Za-z]+\\d+')
    expect(gone).not.toBe(pattern)
    const next = setPattern(setThresholdScope(withSummary, 'field', 'patient'), gone, fieldsOf(pattern)!)
    expect(next.inputs.imageKey).toEqual(['sample', 'roi'])
    expect(next.measurement.thresholds.scope).toBe('global')
    expect(next.export.summaries).toEqual([])
    expect(SettingsSchema.safeParse(next).success).toBe(true)
  })

  it('drops a key the pattern already lost when the pattern changes again', () => {
    const stale = { ...legacy, inputs: { ...legacy.inputs, pattern: renamed, imageKey: ['sample', 'treatment', 'roi'] } }
    expect(setPattern(stale, `${renamed} `, fieldsOf(renamed)!).inputs.imageKey).toEqual(['sample', 'roi'])
  })

  it('keeps references to sample fields and follows the samples key', () => {
    const settings = setThresholdScope(lab, 'field', 'patient')
    const next = setPattern(settings, lab.inputs.pattern.replace('<well>', '<position>'), fieldsOf(lab.inputs.pattern)!)
    expect(next.samples.key).toBe('position')
    expect(next.measurement.thresholds).toMatchObject({ scope: 'field', field: 'patient' })
    expect(next.export.columnOrder).toContain('patient')
    expect(SettingsSchema.safeParse(next).success).toBe(true)
  })
})

describe('grouping changes', () => {
  it('tells settings that regroup the files from those that only measure differently', () => {
    expect(changesGrouping(lab, toggleMetric(lab, 'area'))).toBe(false)
    expect(changesGrouping(lab, renameChannel(lab, 'GFP', 'Green'))).toBe(true)
    expect(changesGrouping(lab, { ...lab, inputs: { ...lab.inputs, include: ['ZProj'] } })).toBe(true)
    expect(changesGrouping(lab, { ...lab, samples: { ...lab.samples, key: null } })).toBe(true)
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
