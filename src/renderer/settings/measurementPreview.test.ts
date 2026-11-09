import { describe, expect, it } from 'vitest'
import { groupFiles } from '../../core/grouping/groupFiles'
import { METRICS } from '../../core/settings/schema'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { exampleNumber, measurementPreview, objectNoun } from './measurementPreview'

const gen5 = BUILT_IN_TEMPLATES[0]
const [image] = groupFiles(['A1ROI1_01_1_1_[Confocal GFP 469,525]_001.tif'], gen5).images

describe('measurementPreview', () => {
  it('lays out the columns as the export names and orders them', () => {
    const { columns } = measurementPreview(gen5, image)
    expect(columns.map((column) => column.name)).toEqual([
      'sample',
      'roi',
      'object_id',
      'channel',
      'score',
      'patient',
      'treatment',
      'threshold',
    ])
    expect(columns.filter((column) => column.metric).map((column) => column.id)).toEqual(['thresholded_mean'])
  })

  it('fills one row per object and measured channel with the first image fields', () => {
    const { rows } = measurementPreview(gen5, image)
    expect(rows.map((row) => row.slice(0, 4))).toEqual([
      ['A1', 'ROI1', '1', 'GFP'],
      ['A1', 'ROI1', '1', 'TRITC'],
      ['A1', 'ROI1', '2', 'GFP'],
    ])
    expect(rows[0][4]).toBe('41.27')
  })

  it('has an example for every metric', () => {
    const all = { ...gen5, measurement: { ...gen5.measurement, metrics: [...METRICS] } }
    expect(measurementPreview(all, undefined).rows.every((row) => row.every((cell) => cell !== undefined))).toBe(true)
  })
})

describe('words', () => {
  it('writes numbers and the object noun', () => {
    expect(exampleNumber(11008)).toBe('11 008')
    expect(exampleNumber(52.9)).toBe('52.90')
    expect(objectNoun(gen5)).toBe('object')
    expect(objectNoun({ ...gen5, segmentation: { ...gen5.segmentation, classes: ['Spheroid'] } })).toBe('spheroid')
  })
})
