import { describe, expect, it } from 'vitest'
import { exportSummary } from './exportSummary'

describe('export summary', () => {
  const result = { folder: '/out', images: 2, objects: 5, notDone: [], problems: [], skipped: [], warnings: [] }

  it('counts what was written', () => {
    expect(exportSummary(result, 'out')).toEqual({ text: 'Exported 2 images (5 objects) to out', warnings: [], details: '' })
    expect(exportSummary({ ...result, images: 1, objects: 1 }, 'out').text).toBe('Exported 1 image (1 object) to out')
    expect(exportSummary({ ...result, images: 0, objects: 0 }, 'out').text).toMatch(/Nothing to export/)
  })

  it('counts images left out, even when nothing else was exported, and names them in the details', () => {
    const skipped = ["A1: its annotation file can't be read"]
    expect(exportSummary({ ...result, images: 0, objects: 0, skipped }, 'out')).toEqual({
      text: 'Nothing was exported',
      warnings: ['1 image left out'],
      details: "Left out A1: its annotation file can't be read",
    })
  })

  it('counts unfinished images, what if-analysis refuses and measurement problems, and lists them all in the details', () => {
    const summary = exportSummary(
      {
        ...result,
        notDone: ['A1ROI1', 'A1ROI2', 'A1ROI3', 'A1ROI4', 'A1ROI5'],
        problems: ['A1ROI2: object 1 covers no pixels'],
        warnings: ['No GFP threshold for patient 3 (scored with 0)', 'A1ROI4 wasn\'t measured: no GFP file'],
      },
      'out',
    )
    expect(summary.warnings).toEqual([
      '5 images not marked done',
      '1 problem if-analysis will refuse',
      '2 measurement problems',
    ])
    expect(summary.details.split('\n')).toEqual([
      'Not marked done (other tools take every exported image as checked): A1ROI1, A1ROI2, A1ROI3, A1ROI4, A1ROI5',
      'if-analysis will refuse A1ROI2: object 1 covers no pixels',
      'No GFP threshold for patient 3 (scored with 0)',
      "A1ROI4 wasn't measured: no GFP file",
    ])
  })
})
