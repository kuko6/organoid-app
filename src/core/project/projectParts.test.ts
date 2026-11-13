import { describe, expect, it } from 'vitest'
import { ProjectPatchSchema, ReconfigurePatchSchema } from './projectParts'
import { BUILT_IN_TEMPLATES } from '../settings/templates'

const settings = BUILT_IN_TEMPLATES[0]

describe('project patch', () => {
  it('takes the parts the workspace changes, and only those it is given', () => {
    const patch = { statuses: { 'ROI 1': 'done' }, lastImage: 'ROI 1' }
    // No defaults fill in the parts left out: they would reset what the file has.
    expect(ProjectPatchSchema.parse(patch)).toEqual(patch)
    expect(ProjectPatchSchema.parse({})).toEqual({})
    expect(Object.keys(ProjectPatchSchema.parse({ thresholds: {}, display: {} }))).toEqual(['display', 'thresholds'])
  })

  it('checks the settings it carries', () => {
    expect(ProjectPatchSchema.parse({ settings }).settings).toMatchObject({ version: settings.version })
    expect(() => ProjectPatchSchema.parse({ settings: { version: 'x' } })).toThrow()
  })

  it('refuses keys outside the workspace parts, like the data folder', () => {
    const moved = { dataFolder: { relative: '..', absolute: '/' } }
    expect(() => ProjectPatchSchema.parse(moved)).toThrow(/dataFolder/)
    expect(() => ProjectPatchSchema.parse({ statuses: {}, name: 'x' })).toThrow(/name/)
    expect(() => ProjectPatchSchema.parse({ statuses: { a: 'finished' } })).toThrow()
  })
})

describe('reconfigure patch', () => {
  it('needs settings, thresholds and display, and nothing else', () => {
    const patch = { settings, thresholds: {}, display: {} }
    expect(ReconfigurePatchSchema.parse(patch)).toMatchObject({ thresholds: {}, display: {} })
    expect(() => ReconfigurePatchSchema.parse({ settings })).toThrow()
    expect(() => ReconfigurePatchSchema.parse({ ...patch, dataFolder: {} })).toThrow(/dataFolder/)
  })
})
