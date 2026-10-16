import { describe, expect, it } from 'vitest'
import type { Point } from '../../core/annotations/types'
import { labelAnchor, objectLabels } from './objectLabels'

const square: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]

describe('labelAnchor', () => {
  it('picks the top-right corner (image y grows downwards)', () => {
    expect(labelAnchor(square)).toEqual([10, 0])
  })
})

describe('objectLabels', () => {
  it('numbers objects in index order and marks the selected one', () => {
    const labels = objectLabels(
      [
        { id: 'a', points: square },
        { id: 'b', points: square.map(([x, y]): Point => [x + 20, y]) },
      ],
      'b',
    )
    expect(labels.map((label) => [label.text, label.position, label.selected])).toEqual([
      ['1', [10, 0], false],
      ['2', [30, 0], true],
    ])
  })

  it('keeps numbers in step with the export when an outline is empty', () => {
    const labels = objectLabels([{ id: 'a', points: [] }, { id: 'b', points: square }], null)
    expect(labels.map((label) => label.text)).toEqual(['2'])
  })
})
