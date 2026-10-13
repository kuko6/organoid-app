import { describe, expect, it } from 'vitest'
import { arrowStep, contrastAxis, moveEdge, windowStep } from './contrastWindow'

describe('contrastAxis', () => {
  it('spans 0-255 for 8-bit planes, one bin per value', () => {
    const axis = contrastAxis({ data: new Uint8Array([10, 20]), range: [10, 20] })
    expect([axis.domain.min, axis.domain.max]).toEqual([0, 255])
    expect(axis.bins).toMatchObject({ width: 1, count: 256 })
  })

  it("spans a 16-bit plane's own values, from 0", () => {
    const axis = contrastAxis({ data: new Uint16Array([180, 5859]), range: [180, 5859] })
    expect([axis.domain.min, axis.domain.max]).toEqual([0, 5859])
    expect(windowStep(axis)).toBe(1)
    expect(arrowStep(axis, false)).toBe(axis.bins.width)
    expect(arrowStep(axis, true)).toBe(axis.bins.width * 10)
  })

  it('steps decimal planes by bins', () => {
    const axis = contrastAxis({ data: new Float32Array([0, 1]), range: [0, 1] })
    expect(windowStep(axis)).toBeCloseTo(1 / 512)
  })
})

describe('moveEdge', () => {
  it('moves one edge', () => {
    expect(moveEdge([100, 900], 'low', 250, 1)).toEqual([250, 900])
    expect(moveEdge([100, 900], 'high', 400, 1)).toEqual([100, 400])
  })

  it('stops an edge one step short of the other', () => {
    expect(moveEdge([100, 900], 'low', 1200, 1)).toEqual([899, 900])
    expect(moveEdge([100, 900], 'high', 20, 1)).toEqual([100, 101])
  })
})
