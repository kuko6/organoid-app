import { describe, expect, it } from 'vitest'
import { compareChoices, FIND_OBJECTS, minAreaHint, minAreaValue } from './findOptions'

describe('Outline all images options', () => {
  it('offers both choices', () => {
    expect(FIND_OBJECTS.map((option) => option.value)).toEqual(['largest', 'all'])
  })

  it('takes whole pixel areas only', () => {
    expect(minAreaValue(5000)).toBe(5000)
    expect(minAreaValue(0)).toBeNull()
    expect(minAreaValue(12.5)).toBeNull()
  })

  it('says how wide the smallest object is', () => {
    expect(minAreaHint(5000)).toBe('Smaller objects are left alone. 5,000 pixels is a disc about 80 px across.')
  })

  it('offers every channel but the one Outline all images looks at to compare with, or nothing', () => {
    expect(compareChoices(['BF', 'DAPI', 'GFP'], ['BF'])).toEqual([
      { value: '', label: 'Nothing' },
      { value: 'DAPI', label: 'DAPI' },
      { value: 'GFP', label: 'GFP' },
    ])
  })
})
