import { describe, expect, it } from 'vitest'
import type { ImageMeasurement } from '../../core/measurement/measure'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { defaultScoreMetric, formatScore, objectScores } from './objectScores'

const lab = BUILT_IN_TEMPLATES[0]

describe('object scores', () => {
  const measurement: ImageMeasurement = {
    background: { GFP: 0, TRITC: 0 },
    objects: [
      { id: 'a', channels: { GFP: { pixels: 2, rawSum: 0, histogram: [[10, 1], [50, 1]] }, TRITC: { pixels: 2, rawSum: 0, histogram: [[5, 2]] } } },
      { id: 'b', channels: { GFP: { pixels: 1, rawSum: 0, histogram: [[40, 1]] }, TRITC: { pixels: 1, rawSum: 0, histogram: [[1, 1]] } } },
    ],
  }

  it('shows the first threshold metric first', () => {
    const settings = { ...lab, measurement: { ...lab.measurement, metrics: ['area' as const, 'thresholded_mean' as const] } }
    expect(defaultScoreMetric(settings)).toBe('thresholded_mean')
  })

  it('scores each object with the cutoffs and averages them like the ROI summary', () => {
    const scores = objectScores(measurement, lab, { GFP: 20, TRITC: 0 }, 'thresholded_mean')
    expect(scores.name).toBe('score')
    expect(scores.channels).toEqual(['GFP', 'TRITC'])
    expect(scores.rows).toEqual([
      { id: 'a', number: 1, values: [25, 5] },
      { id: 'b', number: 2, values: [40, 1] },
    ])
    expect(scores.means).toEqual([32.5, 3])
    expect(formatScore(32.5, false)).toBe('32.50')
    expect(objectScores(measurement, lab, {}, 'area').rows[0].values).toEqual([2, 2])
    expect(formatScore(null, false)).toBe('')
  })
})
