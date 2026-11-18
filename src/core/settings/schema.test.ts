import { describe, expect, it } from 'vitest'
import { loadSettings, patternGroupNames, SETTINGS_VERSION, SettingsSchema } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'
import labGen5 from './templates/lab-gen5.json'

describe('patternGroupNames', () => {
  it('lists named groups, ignoring lookbehinds and unnamed groups', () => {
    expect(patternGroupNames('^(?<a>x)(?:y)(?<=y)(?<b>\\d+)(z)?$')).toEqual(['a', 'b'])
  })
})

describe('built-in templates', () => {
  it('all validate', () => {
    expect(BUILT_IN_TEMPLATES.map((template) => template.name)).toEqual([
      'Gen5',
      'OME-TIFF multichannel',
      'One file per channel',
    ])
  })

  it('fill defaults', () => {
    const lab = BUILT_IN_TEMPLATES[0]
    expect(lab.channels.find((channel) => channel.label === 'BF')?.required).toBe(false)
    expect(lab.channels.find((channel) => channel.label === 'GFP')?.visible).toBe(true)
  })
})

describe('cross-field validation', () => {
  const errors = (json: unknown) =>
    SettingsSchema.safeParse(json).error?.issues.map((issue) => issue.message) ?? []

  it('rejects image keys that are not pattern groups', () => {
    const json = { ...labGen5, inputs: { ...labGen5.inputs, imageKey: ['sample', 'well'] } }
    expect(errors(json)).toContain('Pattern has no group named "well"')
  })

  it('rejects unknown threshold fields and channels', () => {
    const json = {
      ...labGen5,
      measurement: {
        ...labGen5.measurement,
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
      ...labGen5,
      inputs: { ...labGen5.inputs, pattern: '(?<sample>' },
      channels: [labGen5.channels[0], labGen5.channels[0]],
    }
    expect(errors(json)).toContain('Not a valid regular expression')
    expect(() => loadSettings(json)).toThrow()
  })

  it('rejects a different schema version', () => {
    expect(errors({ ...labGen5, version: SETTINGS_VERSION + 1 }).length).toBeGreaterThan(0)
  })

  it('migrates version 1 settings, whose overlap rule could be "block"', () => {
    const v1 = { ...labGen5, version: 1, segmentation: { ...labGen5.segmentation, overlap: 'block' } }
    const migrated = loadSettings(v1)
    expect(migrated.version).toBe(SETTINGS_VERSION)
    expect(migrated.segmentation.overlap).toBe('clip')
    expect(loadSettings({ ...labGen5, version: 1 })).toEqual(loadSettings(labGen5))
    expect(errors({ ...labGen5, segmentation: { ...labGen5.segmentation, overlap: 'block' } }).length).toBeGreaterThan(0)
  })

  it('migrates version 7 settings, which had no Outline all images choices, to the defaults', () => {
    const v7 = { ...labGen5, version: 7 }
    expect(loadSettings(v7)).toEqual(loadSettings(labGen5))
    const defaults = { inputs: { image: 'DAPI' }, objects: 'all', minArea: 5000, compare: null }
    expect(loadSettings(v7).segmentation.find).toEqual(defaults)
    const largest = { ...labGen5, segmentation: { ...labGen5.segmentation, find: { objects: 'largest' } } }
    expect(loadSettings(largest).segmentation.find).toEqual({ ...defaults, objects: 'largest' })
    const tiny = { ...labGen5, segmentation: { ...labGen5.segmentation, find: { minArea: 0 } } }
    expect(errors(tiny).length).toBeGreaterThan(0)
    const unknown = { ...labGen5, segmentation: { ...labGen5.segmentation, find: { compare: 'Hoechst' } } }
    expect(errors(unknown)).toEqual(['Unknown channel "Hoechst"'])
  })

  it("gives Outline all images Auto-outline's channels when it names none (version 8 and earlier), then its own", () => {
    const v8 = { ...labGen5, version: 8, segmentation: { ...labGen5.segmentation, inputs: { image: 'BF' }, find: { objects: 'largest' } } }
    expect(loadSettings(v8).segmentation.find).toMatchObject({ inputs: { image: 'BF' }, objects: 'largest' })
    const own = { ...labGen5, segmentation: { ...labGen5.segmentation, find: { inputs: { image: 'BF' } } } }
    expect(loadSettings(own).segmentation).toMatchObject({ inputs: { image: 'DAPI' }, find: { inputs: { image: 'BF' } } })
    const unknown = { ...labGen5, segmentation: { ...labGen5.segmentation, find: { inputs: { image: 'Hoechst' } } } }
    expect(errors(unknown)).toEqual(['Unknown channel "Hoechst"'])
  })

  it('migrates version 4 filters, a single regex each, to lists of rules', () => {
    const v4 = { ...labGen5, version: 4, inputs: { ...labGen5.inputs, include: 'ZProj' } }
    expect(loadSettings(v4).inputs).toMatchObject({ include: ['ZProj'], exclude: [] })
  })

  it('rejects summary sheet names Excel refuses or that repeat', () => {
    const named = (...names: string[]) => ({
      ...labGen5,
      export: { ...labGen5.export, summaries: names.map((name) => ({ name, by: ['sample'] })) },
    })
    expect(errors(named('Per sample'))).toEqual([])
    expect(errors(named('Per sample', 'Per sample'))).toContain('Another sheet is already called "Per sample"')
    expect(errors(named('Measurements')).length).toBeGreaterThan(0)
    expect(errors(named('a/b')).length).toBeGreaterThan(0)
    expect(errors(named('x'.repeat(32))).length).toBeGreaterThan(0)
  })

  it('migrates version 6 smoothing, a strength in image px, to the default in mask pixels', () => {
    const v6 = (smoothing?: number) => ({
      ...labGen5,
      version: 6,
      segmentation: { ...labGen5.segmentation, ...(smoothing === undefined ? {} : { smoothing }) },
    })
    expect(loadSettings(v6()).segmentation.smoothing).toBe(1)
    expect(loadSettings(v6(2)).segmentation.smoothing).toBe(1)
    expect(loadSettings(v6(16)).segmentation.smoothing).toBe(1)
    // "None" was a choice, not a guess at a size.
    expect(loadSettings(v6(0)).segmentation.smoothing).toBe(0)
    expect(errors({ ...labGen5, segmentation: { ...labGen5.segmentation, smoothing: 16 } }).length).toBeGreaterThan(0)
  })

  it('migrates version 5 settings with nothing hidden', () => {
    const v5 = { ...labGen5, version: 5 }
    expect(loadSettings(v5)).toEqual(loadSettings(labGen5))
    expect(loadSettings(v5).export.hidden).toEqual([])
  })

  it('migrates version 3 settings, dropping the annotation coordinates', () => {
    const v3 = { ...labGen5, version: 3, export: { ...labGen5.export, annotationCoordinates: 'centres' } }
    expect(loadSettings(v3)).toEqual(loadSettings(labGen5))
  })

  it('migrates version 2 summaries, plain field lists, into named sheets', () => {
    const v2 = { ...labGen5, version: 2, export: { ...labGen5.export, summaries: [['sample', 'roi'], ['sample']] } }
    expect(loadSettings(v2).export.summaries).toEqual([
      { name: 'sample, roi summary', by: ['sample', 'roi'], weight: 'object' },
      { name: 'sample summary', by: ['sample'], weight: 'object' },
    ])
  })
})
