import { describe, expect, it } from 'vitest'
import { suggestCutoff } from './autoThreshold'

describe('automatic thresholds', () => {
  const eightBit = { min: 0, max: 255, integer: true, bounded: true }

  it('splits two groups at the first value of the brighter one (Otsu)', () => {
    expect(suggestCutoff([[10, 100], [12, 50], [200, 100], [210, 20]], eightBit, 'otsu')).toBe(13)
  })

  it('starts the signal where the background tail levels off (Triangle)', () => {
    // A peak at 5 falling to a flat tail of 10s up to 50: the line from (5, 1000)
    // to (51, 0) is furthest above the counts at 8.
    const values: [number, number][] = [[5, 1000], [6, 500], [7, 100]]
    for (let value = 8; value <= 50; value++) values.push([value, 10])
    expect(suggestCutoff(values, eightBit, 'triangle')).toBe(8)
  })

  it('suggests nothing for a single value', () => {
    expect(suggestCutoff([[40, 9]], eightBit, 'otsu')).toBeNull()
    expect(suggestCutoff([[40, 9]], eightBit, 'triangle')).toBeNull()
  })

  it('suggests bin edges on wide raw domains', () => {
    const raw = { min: 0, max: 4095, integer: true, bounded: false }
    expect(suggestCutoff([[100, 100], [3000, 100]], raw, 'otsu')).toBe(112)
  })
})
