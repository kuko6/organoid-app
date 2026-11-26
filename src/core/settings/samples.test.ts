import { describe, expect, it } from 'vitest'
import {
  addSampleField,
  addSampleValue,
  assignSampleValue,
  compressKeys,
  countsInSummaries,
  covers,
  knownKeys,
  LEFT_OUT_FIELD,
  parseWell,
  removeSampleField,
  renameSampleField,
  renameSampleValue,
  rowLetters,
  sampleFieldNames,
  sampleFields,
  setLeaveOutOptions,
  setLeftOut,
  setSampleKey,
  skipsImage,
  valuesByKey,
  type Samples,
} from './samples'
import { BUILT_IN_TEMPLATES } from './templates'
import { loadSettings, settingsProblems, type Settings } from './schema'

const ROWS = 'ABCDEFGH'
const PLATE = [...ROWS].flatMap((row) => Array.from({ length: 12 }, (_, at) => `${row}${at + 1}`))

/** The 261120 co-culture plate: columns 1-6 A498, 7-12 SKRC, the same treatments, columns 1 and 7 left out. */
const coculture: Samples = {
  key: 'well',
  fields: [
    { name: 'cell line', values: [{ value: 'A498', at: ['A1:H6'] }, { value: 'SKRC', at: ['A7:H12'] }] },
    {
      name: 'treatment',
      values: ['2', '3', '4', '5', '6'].map((value) => ({
        value,
        at: [`A${value}:H${value}`, `A${Number(value) + 6}:H${Number(value) + 6}`],
      })),
    },
  ],
  leaveOut: { at: ['A1:H1', 'A7:H7'], measure: false, inSummaries: false },
}

function plateSettings(samples: Samples = coculture): Settings {
  const base = BUILT_IN_TEMPLATES[0]
  return { ...base, samples }
}

describe('wells', () => {
  it('reads well names however they are written', () => {
    expect(parseWell('B5')).toMatchObject({ row: 2, column: 5, rowText: 'B', columnText: '5' })
    expect(parseWell('b05')).toMatchObject({ row: 2, column: 5 })
    expect(parseWell('AF48')).toMatchObject({ row: 32, column: 48 })
    expect(parseWell('A0')).toBeNull()
    expect(parseWell('S01')).toMatchObject({ row: 19, column: 1 })
    expect(parseWell('sample1')).toBeNull()
    expect(rowLetters(26)).toBe('Z')
    expect(rowLetters(27)).toBe('AA')
    expect(rowLetters(32)).toBe('AF')
  })

  it('matches places: the same text, the same well, or a range', () => {
    expect(covers('B05', 'B5')).toBe(true)
    expect(covers('A1:H6', 'C4')).toBe(true)
    expect(covers('H6:A1', 'C4')).toBe(true)
    expect(covers('A1:H6', 'C7')).toBe(false)
    expect(covers('S1', 'S1')).toBe(true)
    expect(covers('A1:H6', 'tumour')).toBe(false)
  })

  it('writes sets of wells as rectangles', () => {
    expect(compressKeys(PLATE.filter((well) => parseWell(well)!.column <= 6))).toEqual(['A1:H6'])
    expect(compressKeys(PLATE.filter((well) => [1, 7].includes(parseWell(well)!.column)))).toEqual(['A1:H1', 'A7:H7'])
    expect(compressKeys(['B5'])).toEqual(['B5'])
    // Column by column; anything that reads as a well is written as one ("S02" is S2).
    expect(compressKeys(['B5', 'C5', 'E5', 'S02', 'tumour'])).toEqual(['S2', 'B5:C5', 'E5', 'tumour'])
  })
})

describe('sample fields of an image', () => {
  it('gives each image its values and skips left-out ones', () => {
    expect(sampleFields(coculture, { well: 'B3' })).toEqual({ 'cell line': 'A498', treatment: '3' })
    expect(sampleFields(coculture, { well: 'C9' })).toEqual({ 'cell line': 'SKRC', treatment: '3' })
    expect(sampleFields(coculture, { well: 'C1' })).toEqual({ 'cell line': 'A498' })
    expect(skipsImage(coculture, { well: 'C1' })).toBe(true)
    expect(skipsImage(coculture, { well: 'C2' })).toBe(false)
    expect(sampleFields(coculture, { sample: 'C2' })).toEqual({})
  })

  it('marks measured left-out images and keeps them out of summaries unless asked', () => {
    const measured = { ...coculture, leaveOut: { ...coculture.leaveOut, measure: true } }
    expect(skipsImage(measured, { well: 'C1' })).toBe(false)
    expect(sampleFields(measured, { well: 'C1' })[LEFT_OUT_FIELD]).toBe('yes')
    expect(sampleFields(measured, { well: 'C2' })[LEFT_OUT_FIELD]).toBe('no')
    expect(sampleFieldNames(measured)).toEqual(['cell line', 'treatment', LEFT_OUT_FIELD])
    expect(sampleFieldNames(coculture)).toEqual(['cell line', 'treatment'])
    expect(countsInSummaries(measured, { [LEFT_OUT_FIELD]: 'yes' })).toBe(false)
    expect(countsInSummaries({ ...measured, leaveOut: { ...measured.leaveOut, inSummaries: true } }, { [LEFT_OUT_FIELD]: 'yes' })).toBe(true)
  })

  it('takes a row letter or column number where no value is listed', () => {
    const samples: Samples = {
      key: 'well',
      fields: [
        { name: 'treatment', from: 'row', values: [] },
        { name: 'patient', from: 'column', values: [{ value: 'GAL60', at: ['A5:H5'] }] },
      ],
      leaveOut: { at: [], measure: false, inSummaries: false },
    }
    expect(sampleFields(samples, { well: 'B12' })).toEqual({ treatment: 'B', patient: '12' })
    expect(sampleFields(samples, { well: 'B5' })).toEqual({ treatment: 'B', patient: 'GAL60' })
  })
})

describe('editing samples', () => {
  it('paints values and writes them back as rectangles', () => {
    let settings = plateSettings({ key: 'well', fields: [], leaveOut: { at: [], measure: false, inSummaries: false } })
    settings = addSampleField(settings, 'cell line')
    const column = (c: number) => [...ROWS].map((row) => `${row}${c}`)
    settings = assignSampleValue(settings, 'cell line', [1, 2, 3].flatMap(column), 'A498', PLATE)
    settings = assignSampleValue(settings, 'cell line', column(3), 'SKRC', PLATE)
    expect(settings.samples.fields[0].values).toEqual([
      { value: 'A498', at: ['A1:H2'] },
      { value: 'SKRC', at: ['A3:H3'] },
    ])
    settings = assignSampleValue(settings, 'cell line', ['B1'], null, PLATE)
    expect(settings.samples.fields[0].values[0].at).toEqual(['A1', 'C1:H1', 'A2:H2'])
  })

  it('keeps an added value until it is painted', () => {
    const settings = addSampleValue(addSampleField(plateSettings(), 'dose'), 'dose', '10 µM')
    expect(settings.samples.fields[2]).toEqual({ name: 'dose', values: [{ value: '10 µM', at: [] }] })
  })

  it('renames values, merging into one that exists, and names row and column codes', () => {
    let settings = renameSampleValue(plateSettings(), 'treatment', '2', '3', PLATE)
    const treatment = settings.samples.fields[1]
    expect(treatment.values.map((value) => value.value)).toEqual(['3', '4', '5', '6'])
    expect(valuesByKey(treatment, ['B2', 'B9']).get('B2')).toBe('3')

    settings = addSampleField(plateSettings(), 'patient', 'column')
    settings = renameSampleValue(settings, 'patient', '5', 'GAL60', PLATE)
    const patient = settings.samples.fields[2]
    expect(patient.values).toEqual([{ value: 'GAL60', at: ['A5:H5'] }])
    expect(valuesByKey(patient, ['A4', 'A5']).get('A4')).toBe('4')
  })

  it('leaves wells out and takes them back', () => {
    let settings = setLeftOut(plateSettings(), ['A1', 'B1'], false, PLATE)
    expect(settings.samples.leaveOut.at).toEqual(['C1:H1', 'A7:H7'])
    settings = setLeftOut(settings, ['A12'], true, PLATE)
    expect(settings.samples.leaveOut.at).toEqual(['C1:H1', 'A7:H7', 'A12'])
    settings = setLeaveOutOptions(settings, { measure: true, inSummaries: true })
    expect(settings.samples.leaveOut).toMatchObject({ measure: true, inSummaries: true })
    expect(setLeaveOutOptions(settings, { measure: false }).samples.leaveOut.inSummaries).toBe(false)
  })

  it('keeps places of wells no image has when editing', () => {
    const half = PLATE.filter((well) => parseWell(well)!.column <= 6)
    const settings = assignSampleValue(plateSettings(), 'cell line', ['A1'], 'SKRC', knownKeys(coculture, half))
    expect(settings.samples.fields[0].values).toEqual([
      { value: 'A498', at: ['B1:H1', 'A2:H6'] },
      { value: 'SKRC', at: ['A1', 'A7:H12'] },
    ])
  })

  it('renames and removes fields with every reference', () => {
    let settings = plateSettings()
    settings = {
      ...settings,
      measurement: { ...settings.measurement, thresholds: { ...settings.measurement.thresholds, scope: 'field', field: 'cell line' } },
      export: { ...settings.export, summaries: [{ name: 'By line', by: ['cell line', 'treatment'], weight: 'object' }] },
    }
    const renamed = renameSampleField(settings, 'cell line', 'line')
    expect(renamed.measurement.thresholds.field).toBe('line')
    expect(renamed.export.summaries[0].by).toEqual(['line', 'treatment'])
    expect(settingsProblems(renamed)).toEqual([])

    const removed = removeSampleField(renamed, 'line')
    expect(removed.measurement.thresholds).toMatchObject({ scope: 'global', field: undefined })
    expect(removed.export.summaries[0].by).toEqual(['treatment'])
    expect(settingsProblems(removed)).toEqual([])
  })
})

describe('samples in settings', () => {
  it('accepts sample fields wherever a field is named', () => {
    const settings = plateSettings()
    const thresholded = {
      ...settings,
      measurement: { ...settings.measurement, thresholds: { ...settings.measurement.thresholds, scope: 'field' as const, field: 'cell line' } },
    }
    expect(settingsProblems(thresholded)).toEqual([])
  })

  it('refuses a key the pattern lacks and names that are taken', () => {
    expect(settingsProblems(setSampleKey(plateSettings(), 'plate')).join()).toContain('no group named "plate"')
    const clash = addSampleField(plateSettings(), 'roi')
    expect(settingsProblems(clash).join()).toContain('already read from the file names')
    const reserved = addSampleField(plateSettings(), 'threshold')
    expect(settingsProblems(reserved).join()).toContain('column of its own')
  })

  it('opens version 9 settings without samples', () => {
    const { samples: _samples, ...rest } = BUILT_IN_TEMPLATES[2]
    const loaded = loadSettings({ ...rest, version: 9 })
    expect(loaded.samples).toEqual({ key: null, fields: [], leaveOut: { at: [], measure: false, inSummaries: false } })
  })
})
