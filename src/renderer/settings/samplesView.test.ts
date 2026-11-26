import { describe, expect, it } from 'vitest'
import type { Samples } from '../../core/settings/samples'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import {
  defaultSampleKey,
  editorKeys,
  fieldSummary,
  fieldValues,
  keyValues,
  leftOutSummary,
  parsePlateMap,
  pasteTargets,
  plateFor,
  plateWells,
  sampleKey,
  samplesSummary,
} from './samplesView'

const lab = BUILT_IN_TEMPLATES[0]
const ROWS = 'ABCDEFGH'
const PLATE = [...ROWS].flatMap((row) => Array.from({ length: 12 }, (_, at) => `${row}${at + 1}`))
const images = PLATE.map((well) => ({ fields: { well } }))

const coculture: Samples = {
  key: 'well',
  fields: [
    { name: 'cell line', values: [{ value: 'A498', at: ['A1:H6'] }, { value: 'SKRC', at: ['A7:H12'] }] },
    { name: 'patient', from: 'column', values: [{ value: 'GAL60', at: ['A5:H5'] }] },
  ],
  leaveOut: { at: ['A1:H1', 'A7:H7'], measure: false, inSummaries: false },
}

describe('the key and its plate', () => {
  it('picks the field whose values are wells, and the plate that holds them', () => {
    const settings = { ...lab, samples: { ...lab.samples, key: null } }
    expect(defaultSampleKey(settings, images)).toBe('well')
    expect(sampleKey(settings, images)).toBe('well')
    expect(plateFor(keyValues(images, 'well'))).toMatchObject({ rows: 8, columns: 12 })
    expect(plateFor(['A1', 'B3'])).toMatchObject({ rows: 2, columns: 3 })
    expect(plateFor(['A1', 'P24'])).toMatchObject({ rows: 16, columns: 24 })
    expect(plateFor(['A1', 'slide 2'])).toBeNull()
    expect(plateFor([])).toBeNull()
  })

  it('falls back to the image key when no field holds wells', () => {
    const settings = {
      ...lab,
      inputs: { ...lab.inputs, pattern: '^(?<sample>[^_]+)_(?<channel>.+)\\.tif$', imageKey: ['sample'], imageName: '{sample}' },
      samples: { ...lab.samples, key: null, fields: [] },
    }
    expect(defaultSampleKey(settings, [{ fields: { sample: 'tumour' } }])).toBe('sample')
  })

  it('names plate wells as the images do', () => {
    const wells = plateWells({ rows: 2, columns: 3 }, ['A01', 'B3'])
    expect(wells).toEqual([
      ['A01', 'A2', 'A3'],
      ['B1', 'B2', 'B3'],
    ])
    // The images' own names come first, then the plate's other wells; no well twice.
    const keys = editorKeys(coculture, ['A01'], wells)
    expect(keys.slice(0, 3)).toEqual(['A01', 'A2', 'A3'])
    expect(keys.filter((key) => key === 'A1')).toEqual([])
  })
})

describe('values of a field', () => {
  const keys = keyValues(images, 'well')

  it('lists listed values, then row or column ones, with colours and counts of wells in use', () => {
    const [line, patient] = coculture.fields
    expect(fieldValues(line, coculture, keys)).toEqual([
      { value: 'A498', colour: 1, count: 40, listed: true },
      { value: 'SKRC', colour: 2, count: 40, listed: true },
    ])
    const values = fieldValues(patient, coculture, keys)
    expect(values.map((entry) => entry.value)).toEqual(['GAL60', '1', '2', '3', '4', '6', '7', '8', '9', '10', '11', '12'])
    // Colours go round: the ninth value takes the third colour.
    expect(values[8]).toMatchObject({ value: '9', colour: 3, listed: false })
    expect(values.find((entry) => entry.value === '1')?.count).toBe(0)
  })

  it('says what a field and the left-out wells come to', () => {
    const values = fieldValues(coculture.fields[0], coculture, keys)
    expect(fieldSummary(coculture.fields[0], values, coculture, keys, 'well')).toBe('cell line: A498 in 40 wells, SKRC in 40 wells.')
    expect(leftOutSummary(coculture, keys, 'well')).toBe('16 wells left out: not outlined, measured or exported.')
    const measured = { ...coculture, leaveOut: { ...coculture.leaveOut, measure: true } }
    expect(leftOutSummary(measured, keys, 'well')).toMatch(/^16 wells left out of summary sheets/)
    expect(samplesSummary({ ...lab, samples: coculture }, keys, 'well')).toBe('80 wells (16 left out): cell line, patient')
    expect(samplesSummary({ ...lab, samples: measured }, keys, 'well')).toBe('96 wells (16 left out): cell line, patient')
  })
})

describe('plate maps from Excel', () => {
  const wells = plateWells({ rows: 8, columns: 12 }, [])

  it('drops number and letter headers, so the map lands on A1', () => {
    const plain = 'A498\tA498\tSKRC\nA498\t\tSKRC\n'
    const withHeaders = '\t1\t2\t3\nA\tA498\tA498\tSKRC\nB\tA498\t\tSKRC'
    expect(parsePlateMap(plain)).toEqual(parsePlateMap(withHeaders))
    expect(pasteTargets(parsePlateMap(withHeaders), wells)).toEqual([
      { well: 'A1', value: 'A498' },
      { well: 'A2', value: 'A498' },
      { well: 'A3', value: 'SKRC' },
      { well: 'B1', value: 'A498' },
      { well: 'B2', value: null },
      { well: 'B3', value: 'SKRC' },
    ])
  })

  it('ignores cells beyond the plate', () => {
    const wide = Array.from({ length: 14 }, (_, at) => String(at)).join('\t')
    expect(pasteTargets(parsePlateMap(`x\t${wide}`), wells)).toHaveLength(12)
  })
})
