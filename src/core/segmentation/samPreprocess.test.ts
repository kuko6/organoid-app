import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import reference from './fixtures/samReference.json'
import { modelInput, percentiles, preprocessShape, resizeBilinear, stretchToUint8 } from './samPreprocess'

// Small reference outputs from Pillow, numpy and if-analysis' own to_sam_rgb
// (fixtures/samReference.json): the port must match them exactly.

describe('SAM preprocessing matches Pillow and numpy', () => {
  it('sizes the longest side like get_preprocess_shape', () => {
    expect(preprocessShape(1300, 1960, 1024)).toEqual({ width: reference.shape[1], height: reference.shape[0] })
    expect(preprocessShape(1960, 1960, 1024)).toEqual({ width: 1024, height: 1024 })
  })

  it('resizes like Pillow BILINEAR, shrinking and enlarging', () => {
    const image = Uint8Array.from(reference.image)
    expect([...resizeBilinear(image, reference.width, reference.height, 5, 4)]).toEqual(reference.down)
    expect([...resizeBilinear(image, reference.width, reference.height, 13, 10)]).toEqual(reference.up)
  })

  it('takes numpy percentiles and stretches like sam_prompt_worker', () => {
    const plane = Uint16Array.from(reference.plane)
    expect(percentiles(plane, [1, 99.5])).toEqual(reference.percentiles)
    expect([...stretchToUint8(plane, [1, 99.5])]).toEqual(reference.stretched)
    // The sorting path (float planes) agrees with the histogram path.
    expect(percentiles(Float32Array.from(reference.plane), [1, 99.5])).toEqual(reference.percentiles)
  })

  it('normalises in float32 and pads with zeros', () => {
    const plane = Uint8Array.from([0, 255, 128, 64])
    const tensor = modelInput([plane, plane, plane], 2, 2, {
      percentiles: [1, 99.5],
      longestSide: 3,
      pixelMean: [123.675, 116.28, 103.53],
      pixelStd: [58.395, 57.12, 57.375],
    })
    expect(tensor).toHaveLength(27)
    expect(tensor[0]).toBe(Math.fround(Math.fround(0 - Math.fround(123.675)) / Math.fround(58.395)))
    expect(tensor[2]).toBe(0) // padding column
    expect(tensor[6]).toBe(0) // padding row
  })

  it('rejects a flat channel', () => {
    expect(() => stretchToUint8(new Uint16Array(16).fill(7), [1, 99.5])).toThrow(/no intensity variation/)
  })
})

// A full-size check on a real image, written by
//   uv run --with onnx --with onnxruntime python -m model_export.check_sam_onnx ... --fixture <dir>
// in if-analysis. Point ORGANOID_SAM_FIXTURE at that folder to run it.
const fixtureDir = process.env.ORGANOID_SAM_FIXTURE
describe.runIf(fixtureDir && existsSync(path.join(fixtureDir, 'fixture.json')))('SAM preprocessing on a real image', () => {
  it('reproduces if-analysis byte for byte', () => {
    const dir = fixtureDir!
    const meta = JSON.parse(readFileSync(path.join(dir, 'fixture.json'), 'utf8'))
    const bytes = readFileSync(path.join(dir, 'plane.bin'))
    const plane = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
    expect(percentiles(plane, [1, 99.5])).toEqual(meta.percentiles)

    const stretched = stretchToUint8(plane, [1, 99.5])
    const expectedStretch = new Uint8Array(readFileSync(path.join(dir, 'normalized.bin')))
    expect(countDifferences(stretched, expectedStretch)).toBe(0)

    const resized = resizeBilinear(stretched, meta.width, meta.height, meta.resizedWidth, meta.resizedHeight)
    const expectedRgb = new Uint8Array(readFileSync(path.join(dir, 'resized.bin')))
    const expectedFirstChannel = expectedRgb.filter((_, index) => index % 3 === 0)
    expect(countDifferences(resized, expectedFirstChannel)).toBe(0)
  })
})

function countDifferences(a: Uint8Array, b: Uint8Array): number {
  expect(a.length).toBe(b.length)
  let count = 0
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) count++
  return count
}
