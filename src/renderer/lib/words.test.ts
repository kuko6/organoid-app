import { describe, expect, it } from 'vitest'
import { count, listText } from './words'

describe('words', () => {
  it('counts', () => {
    expect(count(1, 'image')).toBe('1 image')
    expect(count(3, 'patient')).toBe('3 patients')
    expect(count(2, 'roi')).toBe('2 rois')
  })

  it('lists', () => {
    expect(listText([])).toBe('')
    expect(listText(['GFP'])).toBe('GFP')
    expect(listText(['GFP', 'TRITC'])).toBe('GFP and TRITC')
    expect(listText(['BF', 'GFP', 'TRITC'])).toBe('BF, GFP and TRITC')
  })
})
