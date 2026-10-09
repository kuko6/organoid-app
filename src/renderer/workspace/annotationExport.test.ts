import { describe, expect, it } from 'vitest'
import { exportSummary } from './annotationExport'

describe('annotation export summary', () => {
  const result = { folder: '/out', images: 2, objects: 5, notDone: [], problems: [] }

  it('counts what was written', () => {
    expect(exportSummary(result, 'out')).toEqual({ text: 'Exported 2 images (5 objects) to out', warnings: [] })
    expect(exportSummary({ ...result, images: 0, objects: 0 }, 'out').text).toMatch(/Nothing to export/)
  })

  it('warns about unfinished images and what if-analysis refuses, listing a few', () => {
    const { warnings } = exportSummary(
      { ...result, notDone: ['A1ROI1', 'A1ROI2', 'A1ROI3', 'A1ROI4', 'A1ROI5'], problems: ['A1ROI2: object 1 covers no pixels'] },
      'out',
    )
    expect(warnings).toEqual([
      'Not marked done: A1ROI1, A1ROI2, A1ROI3 and 2 more',
      'if-analysis will refuse: A1ROI2: object 1 covers no pixels',
    ])
  })
})
