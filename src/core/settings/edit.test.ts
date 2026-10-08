import { describe, expect, it } from 'vitest'
import { rankTemplates } from '../grouping/detectTemplate'
import { removeChannel, renameChannel, segmentationSlots, setSegmentationInput } from './edit'
import { SettingsSchema } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'

const [kami] = BUILT_IN_TEMPLATES

describe('channel edits keep settings valid', () => {
  it('renames a channel and its model and threshold references', () => {
    const renamed = renameChannel(kami, 'GFP', 'Green')
    expect(renamed.measurement.thresholds.channels).toEqual(['Green', 'TRITC'])
    expect(SettingsSchema.safeParse(renamed).success).toBe(true)

    const nuclei = renameChannel(kami, 'DAPI', 'Nuclei')
    expect(nuclei.segmentation.inputs).toEqual({ image: 'Nuclei' })
    expect(SettingsSchema.safeParse(nuclei).success).toBe(true)
  })

  it('removes a channel and its references', () => {
    const removed = removeChannel(kami, 'TRITC')
    expect(removed.channels.map((channel) => channel.label)).toEqual(['BF', 'DAPI', 'GFP'])
    expect(removed.measurement.thresholds.channels).toEqual(['GFP'])
    expect(SettingsSchema.safeParse(removed).success).toBe(true)
  })
})

describe('segmentation inputs', () => {
  it('points a model slot at another channel, keeping the settings valid', () => {
    const brightfield = setSegmentationInput(kami, 'image', 'BF')
    expect(brightfield.segmentation.inputs).toEqual({ image: 'BF' })
    expect(SettingsSchema.safeParse(brightfield).success).toBe(true)
    expect(SettingsSchema.safeParse(setSegmentationInput(kami, 'image', 'Nope')).success).toBe(false)
  })

  it('assumes a single "image" slot when the settings name none', () => {
    expect(segmentationSlots(kami)).toEqual(['image'])
    expect(segmentationSlots({ ...kami, segmentation: { ...kami.segmentation, inputs: {} } })).toEqual(['image'])
  })
})

describe('rankTemplates', () => {
  it('puts the template that explains the folder first', () => {
    const gen5 = ['DAPI', 'GFP', 'TRITC'].map(
      (channel, index) => `A1ROI1_-2_${index + 2}_1_ZProj[Confocal ${channel}]_001.tif`,
    )
    expect(rankTemplates(gen5, BUILT_IN_TEMPLATES)[0].template.name).toBe('Kami organoids (Gen5)')

    const generic = ['well1_DAPI.tif', 'well1_GFP.tif', 'well2_DAPI.tif', 'well2_GFP.tif']
    expect(rankTemplates(generic, BUILT_IN_TEMPLATES)[0].template.name).toBe('One file per channel')

    const ome = ['a.ome.tif', 'b.ome.tiff']
    expect(rankTemplates(ome, BUILT_IN_TEMPLATES)[0].template.name).toBe('OME-TIFF multichannel')
  })
})
