import { describe, expect, it } from 'vitest'
import { openPanelsTitle, panelToggleTitle } from './panelToggles'

describe('panelToggleTitle', () => {
  it('names the scope a closed thresholds panel would edit', () => {
    expect(panelToggleTitle('thresholds', false, 'T', 'patient 1')).toBe('Show the thresholds for patient 1 (T)')
    expect(panelToggleTitle('thresholds', false, 'T', null)).toBe('Show the thresholds (T)')
  })

  it('says hide when the panel is open', () => {
    expect(panelToggleTitle('thresholds', true, 'T', 'patient 1')).toBe('Hide the thresholds (T)')
    expect(panelToggleTitle('measurements', true, 'M', null)).toBe("Hide this image's measurements (M)")
    expect(panelToggleTitle('measurements', false, 'M', null)).toBe("Show this image's measurements (M)")
  })
})

describe('openPanelsTitle', () => {
  it('names the open panels', () => {
    expect(openPanelsTitle({ thresholds: true, measurements: false })).toBe('Thresholds')
    expect(openPanelsTitle({ thresholds: false, measurements: true })).toBe('Measurements')
    expect(openPanelsTitle({ thresholds: true, measurements: true })).toBe('Thresholds and measurements')
  })
})
