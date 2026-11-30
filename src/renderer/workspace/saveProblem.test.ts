import { describe, expect, it } from 'vitest'
import { saveProblem } from './saveProblem'

const images = [
  { id: 'a', name: 'ROI1' },
  { id: 'b', name: 'ROI2' },
]

describe('saveProblem', () => {
  it('is null when everything is saved', () => {
    expect(saveProblem(images, new Map(), new Map())).toBeNull()
  })

  it('names the one image whose outlines are not saved', () => {
    expect(saveProblem(images, new Map([['b', 'disk full']]), new Map())).toBe('outlines of ROI2 (disk full)')
  })

  it('counts several images, and an image that left the project', () => {
    const both = new Map([
      ['a', 'disk full'],
      ['b', 'disk full'],
    ])
    expect(saveProblem(images, both, new Map())).toBe('outlines of 2 images (disk full)')
    expect(saveProblem(images, new Map([['gone', 'disk full']]), new Map())).toBe('outlines of 1 image (disk full)')
  })

  it('names the parts of the project after the outlines', () => {
    const parts = new Map([
      ['thresholds', 'read-only'],
      ['statuses', 'read-only'],
    ] as const)
    expect(saveProblem(images, new Map(), parts)).toBe('thresholds, done marks (read-only)')
    expect(saveProblem(images, new Map([['a', 'disk full']]), parts)).toBe(
      'outlines of ROI1, thresholds, done marks (disk full)',
    )
  })
})
