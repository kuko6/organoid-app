import { describe, expect, it } from 'vitest'
import { highlightColor, highlightPixels } from './thresholdHighlight'

describe('threshold highlight', () => {
  it('marks the pixels whose converted value reaches the cutoff', () => {
    // imagej-8bit over 0-1023: v * 0.25 + 0.5, truncated; 140 -> 35, 136 -> 34.
    const data = new Uint16Array([0, 136, 140, 1023])
    const pixels = highlightPixels({ data, range: [0, 1023] }, 'imagej-8bit', 35, [255, 0, 255, 128])
    expect([...pixels]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 255, 128, 255, 0, 255, 128])
    // The buffer is reused when it fits.
    expect(highlightPixels({ data, range: [0, 1023] }, 'imagej-8bit', 0, [1, 2, 3, 4], pixels)).toBe(pixels)
  })

  it('uses the complement of the channel colour, or magenta for grey channels', () => {
    expect(highlightColor([0, 255, 0])).toEqual([255, 0, 255])
    expect(highlightColor([255, 255, 255])).toEqual([255, 0, 255])
    expect(highlightColor([255, 0, 0])).toEqual([0, 255, 255])
  })
})
