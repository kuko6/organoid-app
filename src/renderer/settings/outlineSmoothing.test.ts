import { describe, expect, it } from 'vitest'
import { SettingsSchema } from '../../core/settings/schema'
import labGen5 from '../../core/settings/templates/lab-gen5.json'
import { smoothingOptions } from './outlineSmoothing'

describe('smoothingOptions', () => {
  it('offers the named strengths, weakest first', () => {
    expect(smoothingOptions(1).map((option) => option.label)).toEqual(['None', 'Light', 'Medium', 'Strong'])
    expect(smoothingOptions(1).map((option) => option.value)).toEqual(['0', '0.5', '1', '2'])
  })

  it('names the strength a new project starts with', () => {
    const { smoothing } = SettingsSchema.parse(labGen5).segmentation
    expect(smoothingOptions(smoothing).find((option) => option.value === String(smoothing))?.label).toBe('Medium')
  })

  it('lists a value from elsewhere in its place, so it can stay chosen', () => {
    const options = smoothingOptions(1.5)
    expect(options.map((option) => option.value)).toEqual(['0', '0.5', '1', '1.5', '2'])
    expect(options[3].label).toBe('Custom (1.5)')
  })
})
