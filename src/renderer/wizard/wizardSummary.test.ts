import { describe, expect, it } from 'vitest'
import { groupFiles } from '../../core/grouping/groupFiles'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import {
  channelsSummary,
  filesSummary,
  fitText,
  imagesText,
  measurementSummary,
  projectSummary,
  readyText,
} from './wizardSummary'

const gen5 = BUILT_IN_TEMPLATES[0]
const channel = (well: string, roi: number, name: string) => `${well}ROI${roi}_01_1_1_[${name}]_001.tif`
const paths = ['A1', 'B2', 'C3'].flatMap((well) =>
  ['Bright Field', 'Confocal DAPI 405,442', 'Confocal GFP 469,525', 'Confocal TRITC 556,600'].map((name) =>
    channel(well, 1, name),
  ),
)

describe('fitText', () => {
  const fit = { template: gen5, files: 48, images: 12, complete: 12, issues: 0 }

  it('says how a template fits the folder', () => {
    expect(fitText(fit)).toBe('12 images, all complete')
    expect(fitText({ ...fit, complete: 10, issues: 1 })).toBe('12 images, 10 complete, 1 issue')
    expect(fitText({ ...fit, files: 0, images: 0, complete: 0 })).toBe('No matching files')
    expect(fitText({ ...fit, images: 0, complete: 0 })).toBe('No images found')
  })
})

describe('step summaries', () => {
  const result = groupFiles(paths, gen5)

  it('names the images and threshold field values, channels, measurement and first image', () => {
    expect(gen5.name).toMatch(/Gen5/)
    expect(filesSummary(result, gen5)).toBe('3 images from 3 patients')
    expect(channelsSummary(gen5)).toBe('4 channels, GFP and TRITC measured')
    expect(measurementSummary(gen5)).toBe('Thresholded mean (score), a cutoff per patient')
    expect(projectSummary(result)).toBe(`Opens ${result.images[0].name} when created`)
  })
})

describe('project step', () => {
  const result = groupFiles(paths, gen5)

  it('says what the project will be', () => {
    expect(imagesText(result)).toBe(`3, named like ${result.images[0].name}`)
    expect(imagesText(null)).toBe('None yet')
    expect(readyText(result, gen5)).toBe(
      '3 images from 3 patients. Auto-outline looks at DAPI; GFP and TRITC are measured on ImageJ 8-bit values, with a cutoff per patient.',
    )
  })

  it('says when only the area is measured, without cutoffs', () => {
    const area = { ...gen5, measurement: { ...gen5.measurement, metrics: ['area' as const] } }
    expect(measurementSummary(area)).toBe('Area only')
    expect(filesSummary(result, area)).toBe('3 images')
    expect(readyText(result, area)).toBe('3 images. Auto-outline looks at DAPI; only the area is measured.')
  })

  it('says when nothing is measured', () => {
    const none = { ...gen5, channels: gen5.channels.map((channel) => ({ ...channel, roles: [] })) }
    expect(readyText(result, { ...none, segmentation: { ...none.segmentation, inputs: {} } })).toBe(
      '3 images from 3 patients. No channel is measured.',
    )
  })
})
