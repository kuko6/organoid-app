import { describe, expect, it } from 'vitest'
import { averagePlanes, intensityStats, pixelTypeOf, pixelTypeRange, toPixelArray, unifyPixelTypes } from './pixels'

describe('pixel helpers', () => {
  it('names pixel types as Viv does and narrows Float64', () => {
    expect(pixelTypeOf(new Uint16Array(1))).toBe('Uint16')
    expect(pixelTypeOf(toPixelArray(new Float64Array([0.5])))).toBe('Float32')
  })

  it('knows the full range of integer types only', () => {
    expect(pixelTypeRange('Uint16')).toEqual([0, 65_535])
    expect(pixelTypeRange('Int8')).toEqual([-128, 127])
    expect(pixelTypeRange('Float32')).toBeNull()
  })

  it('keeps a shared pixel type and converts mixed planes to Float32', () => {
    const same = unifyPixelTypes([new Uint16Array(2), new Uint16Array(2)])
    expect(same.pixelType).toBe('Uint16')
    const mixed = unifyPixelTypes([new Uint8Array([1, 2]), new Uint16Array([300, 4])])
    expect(mixed.pixelType).toBe('Float32')
    expect([...mixed.planes[1]]).toEqual([300, 4])
  })

  it('averages samples into one plane of the same type', () => {
    const averaged = averagePlanes([new Uint8Array([0, 10]), new Uint8Array([1, 20]), new Uint8Array([1, 30])])
    expect(averaged).toBeInstanceOf(Uint8Array)
    expect([...averaged]).toEqual([1, 20])
  })

  it('reports the range and a percentile window', () => {
    const data = new Uint16Array(10_000).map((_, index) => index)
    const stats = intensityStats(data)
    expect(stats.range).toEqual([0, 9_999])
    expect(stats.autoContrast).toEqual([100, 9_990])
  })

  it('gives a flat plane a non-empty window', () => {
    expect(intensityStats(new Uint16Array(50).fill(7)).autoContrast).toEqual([7, 8])
  })
})
