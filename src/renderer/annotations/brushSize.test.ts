import { describe, expect, it } from 'vitest'
import { BRUSH_SIZES, DEFAULT_BRUSH_SIZE, isBrushSize, stepBrushSize } from './brushSize'

describe('brush sizes', () => {
  it('offers the default and nothing else', () => {
    expect(isBrushSize(DEFAULT_BRUSH_SIZE)).toBe(true)
    expect(isBrushSize(28)).toBe(false)
    expect(isBrushSize('32')).toBe(false)
  })

  it('steps to the neighbouring size and stops at the ends', () => {
    expect(stepBrushSize(32, 1)).toBe(64)
    expect(stepBrushSize(32, -1)).toBe(16)
    expect(stepBrushSize(BRUSH_SIZES[0], -1)).toBe(BRUSH_SIZES[0])
    expect(stepBrushSize(BRUSH_SIZES[BRUSH_SIZES.length - 1], 1)).toBe(BRUSH_SIZES[BRUSH_SIZES.length - 1])
  })
})
