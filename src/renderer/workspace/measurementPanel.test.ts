import { describe, expect, it } from 'vitest'
import type { ImageMeasurement } from '../../core/measurement/measure'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { defaultScoreMetric, formatScore, objectScores } from './objectScores'
import { suggestCutoff } from './autoThreshold'
import { highlightColor, highlightPixels } from './thresholdHighlight'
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

const kami = BUILT_IN_TEMPLATES[0]

describe('object scores', () => {
  const measurement: ImageMeasurement = {
    background: { GFP: 0, TRITC: 0 },
    objects: [
      { id: 'a', channels: { GFP: { pixels: 2, rawSum: 0, histogram: [[10, 1], [50, 1]] }, TRITC: { pixels: 2, rawSum: 0, histogram: [[5, 2]] } } },
      { id: 'b', channels: { GFP: { pixels: 1, rawSum: 0, histogram: [[40, 1]] }, TRITC: { pixels: 1, rawSum: 0, histogram: [[1, 1]] } } },
    ],
  }

  it('shows the first threshold metric first', () => {
    const settings = { ...kami, measurement: { ...kami.measurement, metrics: ['area' as const, 'thresholded_mean' as const] } }
    expect(defaultScoreMetric(settings)).toBe('thresholded_mean')
  })

  it('scores each object with the cutoffs and averages them like the ROI summary', () => {
    const scores = objectScores(measurement, kami, { GFP: 20, TRITC: 0 }, 'thresholded_mean')
    expect(scores.name).toBe('score')
    expect(scores.channels).toEqual(['GFP', 'TRITC'])
    expect(scores.rows).toEqual([
      { id: 'a', number: 1, values: [25, 5] },
      { id: 'b', number: 2, values: [40, 1] },
    ])
    expect(scores.means).toEqual([32.5, 3])
    expect(formatScore(32.5, false)).toBe('32.50')
    expect(objectScores(measurement, kami, {}, 'area').rows[0].values).toEqual([2, 2])
    expect(formatScore(null, false)).toBe('')
  })
})

describe('threshold highlight', () => {
  it('marks the pixels whose converted value reaches the cutoff', () => {
    // imagej-8bit over 0-1023: v * 0.25 + 0.5, truncated; 140 -> 35, 136 -> 34.
    const data = new Uint16Array([0, 136, 140, 1023])
    const pixels = highlightPixels({ data, range: [0, 1023] }, 'imagej-8bit', 35, [255, 0, 255, 128])
    expect([...pixels]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 255, 128, 255, 0, 255, 128])
    // The buffer is reused when it fits.
    expect(highlightPixels({ data, range: [0, 1023] }, 'imagej-8bit', 0, [1, 2, 3, 4], pixels)).toBe(pixels)
  })

  it('uses the complement of the channel colour, or magenta for grey channels', () => {
    expect(highlightColor([0, 255, 0])).toEqual([255, 0, 255])
    expect(highlightColor([255, 255, 255])).toEqual([255, 0, 255])
    expect(highlightColor([255, 0, 0])).toEqual([0, 255, 255])
  })
})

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
