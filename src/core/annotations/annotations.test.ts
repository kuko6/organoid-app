import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AnnotationFiles, annotationFileName } from './annotationFiles'
import { fromFeatureCollection, toFeatureCollection } from './geojson'
import { nearestEdge, pointInPolygon, polygonArea, prepareFreehand, preparePolygon } from './geometry'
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
    expect(await files.counts(['A1ROI1', 'B1ROI1', 'C1ROI1'], 'Organoid')).toEqual({ A1ROI1: 2 })
    await expect(files.read('B1ROI1', 'Organoid')).rejects.toThrow(/B1ROI1.geojson can't be read/)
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
