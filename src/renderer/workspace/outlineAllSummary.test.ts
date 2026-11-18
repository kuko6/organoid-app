import { describe, expect, it } from 'vitest'
import type { OutlineAllProgress } from '../annotations/outlineAll'
import { outlineAllSummary, outlineAllTitle } from './outlineAllSummary'

const progress = (change: Partial<OutlineAllProgress> = {}): OutlineAllProgress => ({
  running: false,
  stopped: false,
  total: 40,
  done: 40,
  outlined: [],
  empty: [],
  doubtful: [],
  skipped: [],
  failed: [],
  ...change,
})

describe('Outline all images summary', () => {
  it('counts the image being outlined while running', () => {
    expect(outlineAllSummary(progress({ running: true, done: 11 })).text).toBe('Outlining 12 of 40…')
    expect(outlineAllSummary(progress({ running: true, done: 40 })).text).toBe('Outlining 40 of 40…')
  })

  it('says what came of it, listing a few images and counting the rest', () => {
    const summary = outlineAllSummary(
      progress({
        outlined: Array.from({ length: 36 }, (_, index) => `I${index}`),
        empty: ['B3', 'C1', 'D4', 'E5'],
        doubtful: ['D2'],
        failed: [{ name: 'H1', error: 'No BF channel' }],
        skipped: ['A1'],
      }),
    )
    expect(summary.text).toBe('Outlined 36 of 40 images')
    expect(summary.warnings).toEqual(['Nothing found in B3, C1, D4 and 1 more', 'Marked ! to check: D2', '1 failed'])
    expect(summary.details.split('\n')).toEqual([
      'Nothing found in: B3, C1, D4, E5',
      'Outline may be off (marked ! in the list): D2',
      'Left as they were (someone started on them): A1',
      'H1 failed: No BF channel',
    ])
  })

  it('says when it was stopped, or had nothing to do', () => {
    expect(outlineAllSummary(progress({ stopped: true, done: 3, outlined: ['A1', 'A2', 'A3'] })).text).toBe(
      'Stopped after outlining 3 of 40 images',
    )
    expect(outlineAllSummary(progress({ total: 0, done: 0 })).text).toMatch(/Nothing to outline/)
  })

  it("says in the button's tooltip what a run would outline, or why it can't", () => {
    expect(outlineAllTitle(34)).toMatch(/^Outlines the objects in the 34 images with no outlines that aren't marked done/)
    expect(outlineAllTitle(1)).toMatch(/^Outlines the objects in the image with no outlines that isn't marked done/)
    expect(outlineAllTitle(0)).toMatch(/^Every image has outlines or is marked done/)
  })
})
