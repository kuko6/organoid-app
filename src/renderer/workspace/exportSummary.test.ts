import { describe, expect, it } from 'vitest'
import { exportSummary } from './exportSummary'

describe('export summary', () => {
  const result = { folder: '/out', images: 2, objects: 5, notDone: [], problems: [], skipped: [], warnings: [] }

  it('counts what was written', () => {
    expect(exportSummary(result, 'out')).toEqual({ text: 'Exported 2 images (5 objects) to out', warnings: [] })
    expect(exportSummary({ ...result, images: 0, objects: 0 }, 'out').text).toMatch(/Nothing to export/)
  })

  it('lists images left out, even when nothing else was exported', () => {
    const skipped = ["A1: its annotation file can't be read"]
    expect(exportSummary({ ...result, images: 0, objects: 0, skipped }, 'out')).toEqual({
      text: 'Nothing was exported.',
      warnings: ["Not exported: A1: its annotation file can't be read"],
    })
  })

  it('warns about unfinished images, what if-analysis refuses and measurement problems', () => {
    const { warnings } = exportSummary(
      {
        ...result,
        notDone: ['A1ROI1', 'A1ROI2', 'A1ROI3', 'A1ROI4', 'A1ROI5'],
        problems: ['A1ROI2: object 1 covers no pixels'],
        warnings: ['No GFP threshold for patient 3 (scored with 0)'],
      },
      'out',
    )
    expect(warnings).toEqual([
      'Not marked done: A1ROI1, A1ROI2, A1ROI3 and 2 more',
      'if-analysis will refuse: A1ROI2: object 1 covers no pixels',
      'No GFP threshold for patient 3 (scored with 0)',
    ])
  })
})
