import { describe, expect, it } from 'vitest'
import { setThresholdScope } from '../../core/settings/edit'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { regroupingSummary, renameChannelState, settingsChangeNotes, trackRename } from './settingsChanges'

const kami = BUILT_IN_TEMPLATES[0]
const set = { '3': { GFP: 35 } }

describe('settings change notes', () => {
  it('says nothing while no threshold is set', () => {
    expect(settingsChangeNotes(kami, setThresholdScope(kami, 'global'), {})).toEqual([])
  })

  it('warns that thresholds keep the old conversion values', () => {
    const raw = { ...kami, measurement: { ...kami.measurement, conversion: 'raw' as const } }
    expect(settingsChangeNotes(kami, raw, set)).toEqual([
      'Your thresholds were set on ImageJ 8-bit values. With Raw values the same numbers mean a different brightness: check them in the measurement panel.',
    ])
  })

  it('warns that thresholds stored under another scope are not used', () => {
    expect(settingsChangeNotes(kami, setThresholdScope(kami, 'image'), set)).toEqual([
      "Your thresholds are stored per patient; per image they aren't used, so set new ones in the measurement panel. The old ones stay saved and come back if you switch back.",
    ])
    expect(settingsChangeNotes(kami, setThresholdScope(kami, 'none'), set)).toEqual([
      'Thresholds will be off. The values you set stay saved.',
    ])
  })
})

describe('channel renames', () => {
  it('keys renames by the original label, through repeated and undone renames', () => {
    const once = trackRename({}, 'GFP', 'Green')
    expect(trackRename(once, 'Green', 'Grün')).toEqual({ GFP: 'Grün' })
    expect(trackRename(once, 'Green', 'GFP')).toEqual({})
  })

  it('moves thresholds and display to the new labels, swaps included', () => {
    const file = { thresholds: { '3': { GFP: 35, TRITC: 30 } }, display: { GFP: { visible: false }, DAPI: { visible: true } } }
    expect(renameChannelState(file, { GFP: 'TRITC', TRITC: 'GFP' })).toEqual({
      thresholds: { '3': { TRITC: 35, GFP: 30 } },
      display: { TRITC: { visible: false }, DAPI: { visible: true } },
    })
  })
})

describe('regrouping summary', () => {
  it('counts kept and new images and flags removed ones with work', () => {
    const before = [{ name: 'A1ROI1' }, { name: 'A1ROI2' }, { name: 'A1ROI3' }]
    const after = [{ name: 'A1ROI1' }, { name: 'B1ROI1' }]
    expect(regroupingSummary(before, after, { statuses: { A1ROI3: 'done' }, counts: { A1ROI2: 0 } })).toEqual({
      kept: 1,
      added: ['B1ROI1'],
      removed: ['A1ROI2', 'A1ROI3'],
      removedWithWork: ['A1ROI3'],
    })
  })
})
