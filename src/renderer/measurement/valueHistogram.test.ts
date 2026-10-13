import { describe, expect, it } from 'vitest'
import {
  binCounts,
  countAtOrAbove,
  histogramBins,
  histogramPath,
  mergeValues,
  planeValues,
  positionValue,
  valuePosition,
} from './valueHistogram'

describe('threshold histogram', () => {
  const eightBit = { min: 0, max: 255, integer: true, bounded: true }

  it('counts a plane in the measurement domain, like the highlight converts it', () => {
    const data = new Uint16Array([0, 136, 140, 141, 1023])
    expect(planeValues({ data, range: [0, 1023] }, 'imagej-8bit')).toEqual([[0, 1], [34, 1], [35, 2], [255, 1]])
    expect(planeValues({ data: new Float32Array([0.5, 0.25, 0.5]), range: [0.25, 0.5] }, 'raw')).toEqual([[0.25, 1], [0.5, 2]])
    expect(mergeValues([[[1, 2], [5, 1]], [[1, 1], [3, 4]]])).toEqual([[1, 3], [3, 4], [5, 1]])
    expect(countAtOrAbove([[34, 1], [35, 2], [255, 1]], 35)).toEqual({ above: 3, total: 4 })
  })

  it('bins whole values so a cutoff line has exactly the counted values to its right', () => {
    const bins = histogramBins(eightBit)
    expect(bins).toEqual({ start: 0, width: 1, count: 256 })
    expect(valuePosition(35, bins)).toBe(35 / 256)
    // Anywhere over value 35's bin picks 35; the ends stay in the domain.
    expect(positionValue(35.9 / 256, bins, eightBit)).toBe(35)
    expect(positionValue(1.2, bins, eightBit)).toBe(255)
    expect(binCounts([[0, 4], [255, 1]], bins)[255]).toBe(1)

    // A 12-bit raw plane: 4096 values in 256 bins of 16.
    const raw = { min: 0, max: 4095, integer: true, bounded: false }
    const wide = histogramBins(raw)
    expect(wide).toEqual({ start: 0, width: 16, count: 256 })
    expect(Array.from(binCounts([[15, 1], [16, 2], [4095, 3]], wide).slice(0, 2))).toEqual([1, 2])
    expect(positionValue(0.5, wide, raw)).toBe(2048)
  })

  it('snaps decimal values to bin edges and keeps the maximum in the last bin', () => {
    const domain = { min: 0, max: 1, integer: false, bounded: false }
    const bins = histogramBins(domain, 4)
    expect(positionValue(0.3, bins, domain)).toBe(0.25)
    expect(binCounts([[1, 1]], bins)[3]).toBe(1)
  })

  it('draws steps scaled to the series peak', () => {
    expect(histogramPath(new Float64Array([0, 2, 1]), 10, false, 'area')).toBe('M0 10V10H1V0H2V5H3V10Z')
    expect(histogramPath(new Float64Array([0, 2, 1]), 10, false, 'line')).toBe('M0 10V10H1V0H2V5H3')
    expect(histogramPath(new Float64Array([0, 0]), 10, true, 'area')).toBe('')
  })
})
