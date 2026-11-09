import { describe, expect, it } from 'vitest'
import type { ImageMeasurement } from '../../core/measurement/measure'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { defaultScoreMetric, formatCount, formatScore, objectScores } from './objectScores'

const lab = BUILT_IN_TEMPLATES[0]

describe('object scores', () => {
  const measurement: ImageMeasurement = {
    background: { GFP: 0, TRITC: 0 },
    objects: [
      { id: 'a', pixels: 2, channels: { GFP: { pixels: 2, rawSum: 0, histogram: [[10, 1], [50, 1]] }, TRITC: { pixels: 2, rawSum: 0, histogram: [[5, 2]] } } },
      { id: 'b', pixels: 1, channels: { GFP: { pixels: 1, rawSum: 0, histogram: [[40, 1]] }, TRITC: { pixels: 1, rawSum: 0, histogram: [[1, 1]] } } },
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
    expect(scores.missing).toEqual([])
    expect(scores.rows).toEqual([
      { id: 'a', number: 1, area: 2, values: [25, 5] },
      { id: 'b', number: 2, area: 1, values: [40, 1] },
    ])
    expect(scores.means).toEqual([32.5, 3])
    expect(scores.meanArea).toBe(1.5)
    expect(formatScore(32.5, false)).toBe('32.50')
  })

  it('leaves channels without a threshold empty, for metrics that need one', () => {
    const scores = objectScores(measurement, lab, { GFP: 20 }, 'thresholded_mean')
    expect(scores.missing).toEqual(['TRITC'])
    expect(scores.rows[0].values).toEqual([25, null])
    expect(scores.means).toEqual([32.5, null])
    expect(formatScore(null, false)).toBe('–')
    expect(objectScores(measurement, lab, {}, 'mean').missing).toEqual([])
  })

  it('shows the area once, not per channel, when the area is the metric shown', () => {
    const scores = objectScores(measurement, lab, {}, 'area')
    expect(scores.channels).toEqual([])
    expect(scores.rows[0]).toMatchObject({ area: 2, values: [] })
    expect(scores.means).toEqual([])
  })
})

describe('formatCount', () => {
  it('groups thousands with thin spaces', () => {
    expect(formatCount(18420)).toBe('18 420')
    expect(formatCount(1234567)).toBe('1 234 567')
    expect(formatCount(999)).toBe('999')
    expect(formatCount(null)).toBe('–')
  })
})
