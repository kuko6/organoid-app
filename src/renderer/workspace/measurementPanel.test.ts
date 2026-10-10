import { describe, expect, it } from 'vitest'
import type { ImageMeasurement } from '../../core/measurement/measure'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { defaultScoreMetric, formatScore, objectScores } from './objectScores'
import { highlightColor, highlightPixels } from './thresholdHighlight'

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
