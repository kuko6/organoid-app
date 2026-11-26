import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AnnotationObject } from '../annotations/types'
import type { LoadedImage } from '../images/types'
import { ProjectMeasurements } from '../measurement/projectMeasurements'
import type { Settings } from '../settings/schema'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { exportFolderName, exportProject } from './projectExport'
import { createProject } from './projectFile'
import { ProjectStore } from './projectStore'

let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'organoid-export-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const square = (index: number, x: number): AnnotationObject => ({
  id: `object-${index}`,
  index,
  class: 'Organoid',
  source: 'polygon',
  points: [[x, 0], [x + 2, 0], [x + 2, 2], [x, 2]],
  createdAt: 'now',
  updatedAt: 'now',
})

/** 8 x 4 planes, every pixel 10 * column (GFP) or 1000 + column (TRITC). */
function fakeImage(id: string): LoadedImage {
  const plane = (value: (x: number) => number) => Uint16Array.from({ length: 32 }, (_, index) => value(index % 8))
  return {
    id,
    width: 8,
    height: 4,
    pixelType: 'Uint16',
    channels: [
      { label: 'GFP', sourceName: null, data: plane((x) => 10 * x), range: [0, 70], autoContrast: [0, 70] },
      { label: 'TRITC', sourceName: null, data: plane((x) => 1000 + x), range: [1000, 1007], autoContrast: [1000, 1007] },
    ],
  }
}

async function project(settings: Settings = BUILT_IN_TEMPLATES[0]) {
  const data = path.join(root, 'plate')
  await mkdir(data)
  for (const image of ['A1ROI1', 'A1ROI2', 'B1ROI1']) {
    for (const channel of ['DAPI', 'GFP', 'TRITC']) await writeFile(path.join(data, `${image}_${channel}.tif`), '')
  }
  const projectDir = path.join(data, 'organoid-project')
  await createProject({ projectDir, dataRoot: data, name: 'P', settings })
  const projects = new ProjectStore()
  const opened = await projects.open(projectDir)
  const id = (name: string) => opened.grouping!.images.find((image) => image.name === name)!.id
  let decoded = 0
  const measurements = new ProjectMeasurements(projects, async (_dir, imageId) => {
    decoded += 1
    return fakeImage(imageId)
  })
  return { data, projectDir, projects, measurements, id, decodes: () => decoded }
}

describe('project export', () => {
  it('names each export folder by its local start time', () => {
    expect(exportFolderName(new Date(2026, 9, 9, 14, 3, 5))).toBe('export-2026-10-09-140305')
  })

  it('writes annotations of images with objects or marked done, laid out like if-analysis output', async () => {
    const { projectDir, projects, measurements, id } = await project()
    await projects.writeAnnotations(projectDir, id('A1ROI1'), [square(3, 0)])
    await projects.update(projectDir, { statuses: { A1ROI2: 'done' }, thresholds: { '1': { GFP: 0, TRITC: 0 } } })

    const result = await exportProject({ projects, measurements }, projectDir, root, null)
    expect(path.dirname(result.folder)).toBe(root)
    expect(path.basename(result.folder)).toMatch(/^export-\d{4}-\d{2}-\d{2}-\d{6}$/)
    expect(result).toMatchObject({ images: 2, objects: 1, notDone: ['A1ROI1'], problems: [], warnings: [] })
    expect((await readdir(result.folder)).sort()).toEqual(['annotations', 'measurements.csv', 'measurements.xlsx'])
    const annotations = path.join(result.folder, 'annotations')
    expect((await readdir(annotations)).sort()).toEqual(['A1ROI1.geojson', 'A1ROI2.geojson'])
    const exported = JSON.parse(await readFile(path.join(annotations, 'A1ROI1.geojson'), 'utf8'))
    // Pixel edges, as stored; numbered by order as object_id.
    expect(exported.features[0].geometry.coordinates).toEqual([[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]])
    expect(exported.features[0]).toMatchObject({ id: 1, properties: { sample: 'A1', roi: 'ROI1', treatment: 'A', patient: '1', object_id: 1 } })
    expect(JSON.parse(await readFile(path.join(annotations, 'A1ROI2.geojson'), 'utf8')).features).toEqual([])

    // GFP 0, 10 in 8 bits: (v - 0) * 256 / 71 + 0.5 -> 0 and 36; the score is their mean.
    const csv = await readFile(path.join(result.folder, 'measurements.csv'), 'utf8')
    expect(csv).toBe(
      'sample,roi,object_id,channel,score,patient,treatment,threshold\r\n' +
        'A1,ROI1,1,GFP,18.0,1,A,0\r\n' +
        // TRITC 1000, 1001 over 1000-1007: 0.5 -> 0 and 32.5 -> 32.
        'A1,ROI1,1,TRITC,16.0,1,A,0\r\n',
    )
    expect((await stat(path.join(result.folder, 'measurements.xlsx'))).size).toBeGreaterThan(0)
  })

  it('measures from the working file while the outlines stay the same, and warns about missing thresholds', async () => {
    const { projectDir, projects, measurements, id, decodes } = await project()
    await projects.writeAnnotations(projectDir, id('A1ROI1'), [square(1, 0), square(2, 4)])
    const first = await exportProject({ projects, measurements }, projectDir, root, null)
    expect(decodes()).toBe(1)
    expect(await readdir(path.join(projectDir, 'measurements'))).toEqual(['A1ROI1.json'])
    expect(first.warnings).toEqual([
      'No GFP threshold for patient 1 (scored with 0)',
      'No TRITC threshold for patient 1 (scored with 0)',
    ])

    // A listed image is exported even when empty; unchanged outlines aren't measured again.
    const second = await exportProject({ projects, measurements }, projectDir, root, [id('A1ROI1'), id('B1ROI1')])
    expect(second.folder).not.toBe(first.folder)
    expect(second.images).toBe(2)
    expect(decodes()).toBe(1)
    await projects.writeAnnotations(projectDir, id('A1ROI1'), [square(1, 1)])
    await exportProject({ projects, measurements }, projectDir, root, [id('A1ROI1')])
    expect(decodes()).toBe(2)
  })

  it('measures again when one of the image files changes', async () => {
    const { data, projectDir, projects, measurements, id, decodes } = await project()
    await projects.writeAnnotations(projectDir, id('A1ROI1'), [square(1, 0)])
    await exportProject({ projects, measurements }, projectDir, root, null)
    expect(decodes()).toBe(1)
    // Same name and id, other pixels: a replaced file, or a channel rule that now picks another file.
    await writeFile(path.join(data, 'A1ROI1_GFP.tif'), 'replaced')
    await exportProject({ projects, measurements }, projectDir, root, null)
    expect(decodes()).toBe(2)
  })

  it('leaves out an image whose annotations cannot be read, and exports the rest', async () => {
    const { projectDir, projects, measurements, id } = await project()
    await projects.writeAnnotations(projectDir, id('A1ROI1'), [square(1, 0)])
    await writeFile(path.join(projectDir, 'annotations', 'A1ROI2.geojson'), '{ broken')
    const result = await exportProject({ projects, measurements }, projectDir, root, null)
    expect(result.images).toBe(1)
    expect(result.skipped).toEqual([expect.stringMatching(/^A1ROI2: A1ROI2\.geojson can't be read/)])
  })
})

describe('image names that share a file', () => {
  it('refuses to read, write or measure those images, so neither overwrites the other', async () => {
    const lab = BUILT_IN_TEMPLATES[0]
    // "{well}" leaves the ROI out: A1ROI1 and A1ROI2 are both "A1".
    const { projectDir, projects, measurements, id } = await project({ ...lab, inputs: { ...lab.inputs, imageName: '{well}' } })
    const opened = await projects.open(projectDir)
    const [first, second] = opened.grouping!.images.filter((image) => image.name === 'A1')
    expect(second).toBeDefined()
    await expect(projects.writeAnnotations(projectDir, first.id, [square(1, 0)])).rejects.toThrow(/same file name as "A1"/)
    await expect(projects.readAnnotations(projectDir, second.id)).rejects.toThrow(/same file name/)
    await expect(measurements.measure(projectDir, first.id, [square(1, 0)])).rejects.toThrow(/same file name/)

    // Other images work as before; the export reports the two it left out.
    await projects.writeAnnotations(projectDir, id('B1'), [square(1, 0)])
    const result = await exportProject({ projects, measurements }, projectDir, root, null)
    expect(result.images).toBe(1)
    expect(result.skipped).toHaveLength(2)
  })
})
