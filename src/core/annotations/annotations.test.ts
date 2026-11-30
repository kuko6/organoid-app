import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AnnotationFiles } from './annotationFiles'
import { annotationFileName } from './fileNames'
import { clipOutline } from './clip'
import { exportProblems, toExportCollection } from './export'
import { fromFeatureCollection, roundPoint, toFeatureCollection } from './geojson'
import {
  clampPoint,
  clipToImage,
  nearestEdge,
  offsetRing,
  offsetToArea,
  perimeter,
  pointInPolygon,
  polygonArea,
  prepareFreehand,
  preparePolygon,
  translate,
  translateWithin,
} from './geometry'
import { rasterise } from './raster'
import type { AnnotationObject, Point } from './types'

const square: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]

const object = (index: number, points = square): AnnotationObject => ({
  id: `id-${index}`,
  index,
  class: 'Organoid',
  source: 'freehand',
  points,
  createdAt: '2026-10-07T00:00:00.000Z',
  updatedAt: '2026-10-07T00:00:00.000Z',
})

describe('geometry', () => {
  it('measures, cleans and rejects degenerate polygons', () => {
    expect(polygonArea(square)).toBe(100)
    expect(preparePolygon([...square, [0, 0.2]])).toEqual(square)
    expect(preparePolygon([[0, 0], [5, 5], [10, 10]])).toBeNull()
    expect(preparePolygon([[0, 0], [Number.NaN, 1], [1, 1]])).toBeNull()
  })

  it('simplifies a dense freehand stroke to a bounded ring', () => {
    const circle: Point[] = Array.from({ length: 5000 }, (_, index) => {
      const angle = (index / 5000) * Math.PI * 2
      return [500 + 400 * Math.cos(angle), 500 + 400 * Math.sin(angle)]
    })
    const result = prepareFreehand(circle)!
    expect(result.length).toBeGreaterThanOrEqual(3)
    expect(result.length).toBeLessThanOrEqual(160)
    expect(polygonArea(result)).toBeGreaterThan(0.95 * Math.PI * 400 ** 2)
  })

  it('offsets a ring outward whichever way it winds, and to a target area', () => {
    const square: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]]
    for (const ring of [square, [...square].reverse()]) {
      expect(polygonArea(offsetRing(ring, 1))).toBeCloseTo(144)
      expect(polygonArea(offsetRing(ring, -1))).toBeCloseTo(64)
    }
    expect(perimeter(square)).toBe(40)
    expect(polygonArea(offsetToArea(square, 110, 1))).toBeCloseTo(110, 1)
    // Never further than the limit: 1 px out gives 144, not 200.
    expect(polygonArea(offsetToArea(square, 200, 1))).toBeCloseTo(144)
  })

  it('keeps outlines on the image', () => {
    const image = { width: 8, height: 8 }
    // Off the left and top sides: clipped to the part on the image.
    expect(polygonArea(clipToImage(translate(square, -5, -4), image))).toBeCloseTo(30)
    expect(clipToImage(translate(square, 20, 0), image)).toEqual([])
    // A U whose base is cut off: both legs (2 × 4 each) stay, joined along the border.
    const u: Point[] = [[1, 4], [3, 4], [3, 9], [5, 9], [5, 4], [7, 4], [7, 10], [1, 10]]
    expect(polygonArea(clipToImage(u, image))).toBeCloseTo(16)
    expect(clampPoint([-1, 9], image)).toEqual([0, 8])
    // A move stops at the border, and never takes a ring further off it.
    expect(translateWithin([[1, 1], [3, 1], [3, 3]], -5, 10, image)).toEqual([[0, 6], [2, 6], [2, 8]])
    expect(translateWithin([[-2, 1], [3, 1], [3, 3]], -5, 0, image)).toEqual([[-2, 1], [3, 1], [3, 3]])
    // Edges along the border don't grow: 1 px out on the free sides only.
    const corner: Point[] = [[0, 0], [4, 0], [4, 4], [0, 4]]
    const grown = offsetToArea(corner, 25, 1, image)
    expect(grown.every(([x, y]) => x >= 0 && y >= 0)).toBe(true)
    expect(polygonArea(grown)).toBeCloseTo(25, 1)
  })

  it('clips outlines out of existing objects', () => {
    const existing = translate(square, 6, 0)
    // Overlapping the right 4 px: cut back to exactly the neighbour's edge.
    const clipped = clipOutline(square, [existing])!
    expect(polygonArea(clipped)).toBeCloseTo(60)
    expect(Math.max(...clipped.map(([x]) => x))).toBeCloseTo(6)
    const width = 20
    const pixels = rasterise([clipped], width, width)
    const taken = rasterise([existing], width, width)
    expect(pixels.some((value, index) => value === 1 && taken[index] === 1)).toBe(false)
    // Untouched outlines come back as they are, and so do ones around a whole object.
    expect(clipOutline(square, [translate(square, 10, 0)])).toBe(square)
    const around = translate(square, -5, -5).map(([x, y]): Point => [3 * x, 3 * y])
    expect(clipOutline(around, [square])).toBe(around)
    // Nothing left inside an object; the larger piece left of one cut in two.
    expect(clipOutline([[2, 2], [8, 2], [8, 8], [2, 8]], [square])).toBeNull()
    const bar: Point[] = [[0, 4], [20, 4], [20, 6], [0, 6]]
    expect(polygonArea(clipOutline(bar, [[[5, 0], [7, 0], [7, 10], [5, 10]]])!)).toBeCloseTo(26)
    // A self-crossing freehand stroke (a figure eight) still clips.
    const eight: Point[] = [[0, 0], [10, 10], [10, 0], [0, 10]]
    expect(clipOutline(eight, [[[-1, -1], [4, -1], [4, 11], [-1, 11]]])).not.toBeNull()
  })

  it('rasterises by pixel centre, agreeing with the hit test', () => {
    const star: Point[] = Array.from({ length: 14 }, (_, index) => {
      const angle = (index / 14) * 2 * Math.PI
      const radius = index % 2 ? 4.3 : 9.7
      return [12.2 + radius * Math.cos(angle), 11.6 + radius * Math.sin(angle)]
    })
    const width = 24
    const height = 22
    const mask = rasterise([star], width, height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) expect(mask[y * width + x] === 1).toBe(pointInPolygon([x + 0.5, y + 0.5], star))
    }
    // An axis-aligned square on pixel edges covers exactly its pixels, clipped to the image.
    const square = rasterise([[[-2, 1], [3, 1], [3, 4], [-2, 4]]], 5, 5)
    expect(square.reduce((sum, value) => sum + value, 0)).toBe(9)
  })

  it('hit-tests and finds the nearest edge', () => {
    expect(pointInPolygon([5, 5], square)).toBe(true)
    expect(pointInPolygon([15, 5], square)).toBe(false)
    expect(nearestEdge([5, -1], square)).toEqual({ insertAt: 1, projected: [5, 0] })
    expect(nearestEdge([-1, 5], square)).toEqual({ insertAt: 4, projected: [0, 5] })
  })
})

describe('GeoJSON', () => {
  it('writes closed rings ordered by index and reads them back', () => {
    const file = toFeatureCollection('A1ROI1', [object(2), object(1)])
    expect(file.features.map((feature) => feature.properties.index)).toEqual([1, 2])
    const ring = file.features[0].geometry.coordinates[0]
    expect(ring[0]).toEqual(ring[ring.length - 1])
    expect(fromFeatureCollection(JSON.parse(JSON.stringify(file)), 'Object')).toEqual([object(1), object(2)])
  })

  it('stores coordinates to 0.01 px', () => {
    const precise = object(1, [
      [523.4567891, 10.004],
      [600.005, 10],
      [600, 700.12345],
    ])
    const ring = toFeatureCollection('A1ROI1', [precise]).features[0].geometry.coordinates[0]
    expect(ring).toEqual([
      [523.46, 10],
      [600.01, 10],
      [600, 700.12],
      [523.46, 10],
    ])
  })

  it('keeps the prompts a model outline came from', () => {
    const prompted = {
      ...object(1),
      source: 'prompt' as const,
      prompts: { points: [{ x: 5.123456, y: 5, positive: true }], box: [0, 0, 10.004, 10] as [number, number, number, number] },
    }
    const [read] = fromFeatureCollection(JSON.parse(JSON.stringify(toFeatureCollection('A1ROI1', [prompted]))), 'Object')
    expect(read.prompts).toEqual({ points: [{ x: 5.12, y: 5, positive: true }], box: [0, 0, 10, 10] })
  })

  it('keeps the mark on an outline Outline all images was unsure of, and only that one', () => {
    const unsure = { ...object(1), source: 'auto' as const, doubtful: true as const }
    const file = toFeatureCollection('A1ROI1', [unsure, object(2)])
    expect(file.features.map((feature) => feature.properties.doubtful)).toEqual([true, undefined])
    expect(fromFeatureCollection(JSON.parse(JSON.stringify(file)), 'Object')).toEqual([unsure, object(2)])
  })

  it('reads plain polygon features from other tools, dropping holes', () => {
    const foreign = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 7,
          properties: { segmentation: 7 },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [[0, 0], [10, 0], [10, 10], [0, 0]],
              [[2, 2], [3, 2], [3, 3], [2, 2]],
            ],
          },
        },
      ],
    }
    const [read] = fromFeatureCollection(foreign, 'Organoid')
    expect(read).toMatchObject({ index: 1, class: 'Organoid', source: 'polygon', points: [[0, 0], [10, 0], [10, 10]] })
    expect(read.id).toMatch(/[0-9a-f-]{36}/)
  })

  it('rejects geometry it cannot edit', () => {
    const multi = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [] } }] }
    expect(() => fromFeatureCollection(multi, 'Organoid')).toThrow(/only Polygon/)
  })
})

describe('annotation export', () => {
  const star: Point[] = Array.from({ length: 14 }, (_, index) => {
    const angle = (index / 14) * 2 * Math.PI
    const radius = index % 2 ? 4.3 : 9.7
    return [12.2 + radius * Math.cos(angle), 11.6 + radius * Math.sin(angle)]
  })
  const options = { fields: { sample: 'A1' }, objectProperty: 'segmentation' } as const

  it('writes the stored coordinates, cutting imported outlines at 0 without changing their pixels', () => {
    const image = { width: 24, height: 22 }
    const stored = star.map(roundPoint)
    expect(toExportCollection([object(1, stored)], options).features[0].geometry.coordinates[0]).toEqual([...stored, stored[0]])
    // An imported outline past the top-left corner: if-analysis rejects negative coordinates.
    const imported = translate(star, -6, -5).map(roundPoint)
    const cut = toExportCollection([object(1, imported)], options).features[0].geometry.coordinates[0]
    expect(cut.every(([x, y]) => x >= 0 && y >= 0)).toBe(true)
    expect(rasterise([cut], image.width, image.height)).toEqual(rasterise([imported], image.width, image.height))
  })

  it('numbers objects by index order and keeps only what other tools read', () => {
    const exported = toExportCollection([object(7), object(2, translate(square, 20, 0))], options)
    expect(exported.features.map((feature) => feature.id)).toEqual([1, 2])
    expect(exported.features[0].geometry.coordinates[0][0]).toEqual([20, 0])
    expect(exported.features[1].properties).toEqual({
      objectType: 'annotation',
      classification: { name: 'Organoid' },
      sample: 'A1',
      segmentation: 2,
    })
  })

  it('reports what if-analysis would refuse', () => {
    const sliver: Point[] = [[30.1, 30.1], [30.4, 30.1], [30.4, 30.4]]
    expect(exportProblems([object(1), object(2, translate(square, 5, 0)), object(3, sliver)])).toEqual([
      'objects 1 and 2 share pixels',
      'object 3 covers no pixels',
    ])
    expect(exportProblems([object(1), object(2, translate(square, 10, 0))])).toEqual([])
  })
})

describe('annotation files', () => {
  let projectDir: string
  beforeEach(async () => {
    projectDir = await mkdtemp(path.join(os.tmpdir(), 'organoid-annotations-'))
  })
  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true })
  })

  it('names files safely', () => {
    expect(annotationFileName('A1ROI1')).toBe('A1ROI1.geojson')
    expect(annotationFileName('plate 1/A1:2')).toBe('plate 1_A1_2.geojson')
  })

  it('writes in order, reads back and counts per image', async () => {
    const files = new AnnotationFiles(projectDir)
    expect(await files.read('A1ROI1', 'Organoid')).toEqual([])
    await Promise.all([files.write('A1ROI1', [object(1)]), files.write('A1ROI1', [object(1), object(2)])])
    expect(await files.read('A1ROI1', 'Organoid')).toHaveLength(2)
    expect(await readdir(path.join(projectDir, 'annotations'))).toEqual(['A1ROI1.geojson'])

    await writeFile(path.join(projectDir, 'annotations', 'B1ROI1.geojson'), 'not json')
    expect(await files.tally(['A1ROI1', 'B1ROI1', 'C1ROI1'], 'Organoid')).toEqual({ counts: { A1ROI1: 2 }, doubtful: [] })
    await expect(files.read('B1ROI1', 'Organoid')).rejects.toThrow(/B1ROI1.geojson can't be read/)
  })

  it('names the images with an outline to check, in the order asked', async () => {
    const files = new AnnotationFiles(projectDir)
    const unsure = { ...object(1), source: 'auto' as const, doubtful: true as const }
    await files.write('A1ROI1', [object(1)])
    await files.write('B1ROI1', [unsure, object(2)])
    await files.write('C1ROI1', [unsure])
    expect(await files.tally(['C1ROI1', 'A1ROI1', 'B1ROI1'], 'Organoid')).toEqual({
      counts: { A1ROI1: 1, B1ROI1: 2, C1ROI1: 1 },
      doubtful: ['C1ROI1', 'B1ROI1'],
    })
  })

  it('stores what if-analysis reads: a FeatureCollection of closed polygons', async () => {
    const files = new AnnotationFiles(projectDir)
    await mkdir(path.join(projectDir, 'annotations'), { recursive: true })
    await files.write('A1ROI1', [object(1)])
    const json = JSON.parse(await readFile(path.join(projectDir, 'annotations', 'A1ROI1.geojson'), 'utf8'))
    expect(json.type).toBe('FeatureCollection')
    expect(json.features[0].geometry.type).toBe('Polygon')
    expect(json.features[0].geometry.coordinates[0]).toHaveLength(5)
  })
})
