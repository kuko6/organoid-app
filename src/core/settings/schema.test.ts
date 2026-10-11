import { describe, expect, it } from 'vitest'
import { loadSettings, patternGroupNames, SETTINGS_VERSION, SettingsSchema } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'
import kamiGen5 from './templates/kami-gen5.json'

describe('patternGroupNames', () => {
  it('lists named groups, ignoring lookbehinds and unnamed groups', () => {
    expect(patternGroupNames('^(?<a>x)(?:y)(?<=y)(?<b>\\d+)(z)?$')).toEqual(['a', 'b'])
  })
})

describe('built-in templates', () => {
  it('all validate', () => {
    expect(BUILT_IN_TEMPLATES.map((template) => template.name)).toEqual([
      'Kami organoids (Gen5)',
      'OME-TIFF multichannel',
      'One file per channel',
    ])
  })

  it('fill defaults', () => {
    const kami = BUILT_IN_TEMPLATES[0]
    expect(kami.channels.find((channel) => channel.label === 'BF')?.required).toBe(false)
    expect(kami.channels.find((channel) => channel.label === 'GFP')?.visible).toBe(true)
  })
})

describe('cross-field validation', () => {
  const errors = (json: unknown) =>
    SettingsSchema.safeParse(json).error?.issues.map((issue) => issue.message) ?? []

  it('rejects image keys that are not pattern groups', () => {
    const json = { ...kamiGen5, inputs: { ...kamiGen5.inputs, imageKey: ['sample', 'well'] } }
    expect(errors(json)).toContain('Pattern has no group named "well"')
  })

  it('rejects unknown threshold fields and channels', () => {
    const json = {
      ...kamiGen5,
      measurement: {
        ...kamiGen5.measurement,
        thresholds: { scope: 'field', field: 'donor', channels: ['Cy5'] },
      },
    }
    expect(errors(json)).toEqual(
      expect.arrayContaining([
        'Pick a pattern field for the threshold scope',
        'Unknown channel "Cy5"',
      ]),
    )
  })

  it('rejects invalid regexes and duplicate labels', () => {
    const json = {
      ...kamiGen5,
      inputs: { ...kamiGen5.inputs, pattern: '(?<sample>' },
      channels: [kamiGen5.channels[0], kamiGen5.channels[0]],
    }
    expect(errors(json)).toContain('Not a valid regular expression')
    expect(() => loadSettings(json)).toThrow()
  })

  it('rejects a different schema version', () => {
    expect(errors({ ...kamiGen5, version: SETTINGS_VERSION + 1 }).length).toBeGreaterThan(0)
  })

  it('migrates version 1 settings, whose overlap rule could be "block"', () => {
    const v1 = { ...kamiGen5, version: 1, segmentation: { ...kamiGen5.segmentation, overlap: 'block' } }
    const migrated = loadSettings(v1)
    expect(migrated.version).toBe(SETTINGS_VERSION)
    expect(migrated.segmentation.overlap).toBe('clip')
    expect(loadSettings({ ...kamiGen5, version: 1 })).toEqual(loadSettings(kamiGen5))
    expect(errors({ ...kamiGen5, segmentation: { ...kamiGen5.segmentation, overlap: 'block' } }).length).toBeGreaterThan(0)
  })

  it('migrates version 4 filters, a single regex each, to lists of rules', () => {
    const v4 = { ...kamiGen5, version: 4, inputs: { ...kamiGen5.inputs, include: 'ZProj' } }
    expect(loadSettings(v4).inputs).toMatchObject({ include: ['ZProj'], exclude: [] })
  })

  it('rejects summary sheet names Excel refuses or that repeat', () => {
    const named = (...names: string[]) => ({
      ...kamiGen5,
      export: { ...kamiGen5.export, summaries: names.map((name) => ({ name, by: ['sample'] })) },
    })
    expect(errors(named('Per sample'))).toEqual([])
    expect(errors(named('Per sample', 'Per sample'))).toContain('Another sheet is already called "Per sample"')
    expect(errors(named('Measurements')).length).toBeGreaterThan(0)
    expect(errors(named('a/b')).length).toBeGreaterThan(0)
    expect(errors(named('x'.repeat(32))).length).toBeGreaterThan(0)
  })

  it('migrates version 3 settings, dropping the annotation coordinates', () => {
    const v3 = { ...kamiGen5, version: 3, export: { ...kamiGen5.export, annotationCoordinates: 'centres' } }
    expect(loadSettings(v3)).toEqual(loadSettings(kamiGen5))
  })

  it('migrates version 2 summaries, plain field lists, into named sheets', () => {
    const v2 = { ...kamiGen5, version: 2, export: { ...kamiGen5.export, summaries: [['sample', 'roi'], ['sample']] } }
    expect(loadSettings(v2).export.summaries).toEqual([
      { name: 'sample, roi summary', by: ['sample', 'roi'], weight: 'object' },
      { name: 'sample summary', by: ['sample'], weight: 'object' },
    ])
  })
})
