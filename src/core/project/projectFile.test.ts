import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { createProject, readProject, saveProject } from './projectFile'
import { ProjectStore } from './projectStore'
import { RecentProjects } from './recents'

let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'organoid-project-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('project file', () => {
  it('creates, reads back and refuses to overwrite', async () => {
    const data = path.join(root, 'plate')
    const projectDir = path.join(data, 'organoid-project')
    const created = await createProject({ projectDir, dataRoot: data, name: 'Plate 1', settings: BUILT_IN_TEMPLATES[0] })
    expect(created.dataFolder.relative).toBe('..')
    expect(created.thresholds).toEqual({})

    const { file, dataRoot } = await readProject(projectDir)
    expect(file.settings.name).toBe('Kami organoids (Gen5)')
    expect(dataRoot).toBe(data)
    // No temp files are left behind by the atomic write.
    expect(await readdir(projectDir)).toEqual(['project.json'])

    await expect(
      createProject({ projectDir, dataRoot: data, name: 'Again', settings: BUILT_IN_TEMPLATES[0] }),
    ).rejects.toThrow(/already exists/)
  })

  it('finds the data through the relative path after both folders move together', async () => {
    const data = path.join(root, 'plate')
    const projectDir = path.join(data, 'organoid-project')
    await createProject({ projectDir, dataRoot: data, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    const moved = path.join(root, 'moved')
    await rename(data, moved)
    expect((await readProject(path.join(moved, 'organoid-project'))).dataRoot).toBe(moved)
  })

  it('reports a missing data folder instead of failing', async () => {
    const projectDir = path.join(root, 'project')
    await createProject({ projectDir, dataRoot: path.join(root, 'gone'), name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    expect((await readProject(projectDir)).dataRoot).toBeNull()
  })

  it('round-trips saved state', async () => {
    const projectDir = path.join(root, 'project')
    const file = await createProject({ projectDir, dataRoot: root, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    await saveProject(projectDir, {
      ...file,
      thresholds: { '3': { GFP: 41, TRITC: 25 } },
      statuses: { A1ROI1: 'done' },
      lastImage: 'A1ROI2',
    })
    const saved = JSON.parse(await readFile(path.join(projectDir, 'project.json'), 'utf8'))
    expect(saved.thresholds['3'].GFP).toBe(41)
    expect((await readProject(projectDir)).file.lastImage).toBe('A1ROI2')
  })
})

describe('recent projects', () => {
  it('keeps the newest first without duplicates and tolerates a missing file', async () => {
    const recents = new RecentProjects(path.join(root, 'recent.json'))
    expect(await recents.list()).toEqual([])
    const entry = (projectDir: string) => ({ projectDir, name: projectDir, openedAt: '', done: 0, total: 1 })
    await recents.touch(entry('a'))
    await recents.touch(entry('b'))
    await recents.touch(entry('a'))
    expect((await recents.list()).map((item) => item.projectDir)).toEqual(['a', 'b'])
    await recents.remove('a')
    expect((await recents.list()).map((item) => item.projectDir)).toEqual(['b'])
  })
})

describe('project store', () => {
  it('opens a project, applies patches in order and rejects invalid ones', async () => {
    const projectDir = path.join(root, 'project')
    await createProject({ projectDir, dataRoot: root, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    const store = new ProjectStore()
    const opened = await store.open(projectDir)
    expect(opened.grouping?.images).toEqual([])

    // Fire two saves without waiting: the later state must be the one on disk.
    const first = store.update(projectDir, { lastImage: 'A1ROI1' })
    const second = store.update(projectDir, { display: { GFP: { visible: false, contrast: [10, 900] } } })
    await Promise.all([first, second])
    const saved = (await readProject(projectDir)).file
    expect(saved.lastImage).toBe('A1ROI1')
    expect(saved.display.GFP).toEqual({ visible: false, contrast: [10, 900] })

    await expect(store.update(projectDir, { display: { GFP: { color: 'green' } } })).rejects.toThrow()

    // The workspace may switch the model's channel, but not regroup files.
    const settings = saved.settings
    const switched = await store.update(projectDir, {
      settings: { ...settings, segmentation: { ...settings.segmentation, inputs: { image: 'BF' } } },
    })
    expect(switched.settings.segmentation.inputs).toEqual({ image: 'BF' })
    await expect(
      store.update(projectDir, { settings: { ...settings, inputs: { ...settings.inputs, include: 'ZProj' } } }),
    ).rejects.toThrow(/file grouping or channels/)
    expect(() => store.image(projectDir, 'missing')).toThrow(/no longer part/)
    await expect(store.update(path.join(root, 'other'), {})).rejects.toThrow(/Open the project/)
  })

  it('exports annotations of images with objects or marked done, for if-analysis', async () => {
    const data = path.join(root, 'plate')
    await mkdir(data)
    for (const image of ['A1ROI1', 'A1ROI2', 'B1ROI1']) {
      for (const channel of ['DAPI', 'GFP', 'TRITC']) await writeFile(path.join(data, `${image}_${channel}.tif`), '')
    }
    const projectDir = path.join(data, 'organoid-project')
    await createProject({ projectDir, dataRoot: data, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    const store = new ProjectStore()
    const opened = await store.open(projectDir)
    const id = (name: string) => opened.grouping!.images.find((image) => image.name === name)!.id
    await store.writeAnnotations(projectDir, id('A1ROI1'), [
      {
        id: 'a',
        index: 3,
        class: 'Organoid',
        source: 'polygon',
        points: [[0, 0], [4, 0], [4, 4], [0, 4]],
        createdAt: 'now',
        updatedAt: 'now',
      },
    ])
    await store.update(projectDir, { statuses: { A1ROI2: 'done' } })

    const result = await store.exportAnnotations(projectDir, root, null)
    const out = result.folder
    expect(path.dirname(out)).toBe(root)
    expect(path.basename(out)).toMatch(/^annotations-\d{4}-\d{2}-\d{2}-\d{6}$/)
    expect(result).toMatchObject({ images: 2, objects: 1, notDone: ['A1ROI1'], problems: [] })
    expect((await readdir(out)).sort()).toEqual(['A1ROI1.geojson', 'A1ROI2.geojson'])
    const exported = JSON.parse(await readFile(path.join(out, 'A1ROI1.geojson'), 'utf8'))
    // Kami: pixel centres on integers, clamped at 0; numbered by order under the export's object column.
    expect(exported.features[0].geometry.coordinates).toEqual([[[0, 0], [3.5, 0], [3.5, 3.5], [0, 3.5], [0, 0]]])
    expect(exported.features[0]).toMatchObject({ id: 1, properties: { sample: 'A1', roi: '1', segmentation: 1 } })
    expect(JSON.parse(await readFile(path.join(out, 'A1ROI2.geojson'), 'utf8')).features).toEqual([])

    // A listed image is written even when empty, and every export gets its own folder.
    const again = await store.exportAnnotations(projectDir, root, [id('B1ROI1')])
    expect(again.images).toBe(1)
    expect(again.folder).not.toBe(out)
    expect(await readdir(again.folder)).toEqual(['B1ROI1.geojson'])
  })
})
