import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renameChannel } from '../settings/edit'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { createProject, readProject, saveProject } from './projectFile'
import { ProjectStore } from './projectStore'
import { projectProgress, RecentProjects } from './recents'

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
    expect(file.settings.name).toBe('Gen5')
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

  it('updates the progress of a listed project in place', async () => {
    const recents = new RecentProjects(path.join(root, 'recent.json'))
    const entry = (projectDir: string) => ({ projectDir, name: projectDir, openedAt: '', done: 0, total: 3 })
    await recents.touch(entry('a'))
    await recents.touch(entry('b'))
    await Promise.all([recents.progress('a', { done: 1, total: 3 }), recents.progress('a', { done: 2, total: 3 })])
    await recents.progress('missing', { done: 1, total: 1 })
    expect(await recents.list()).toEqual([entry('b'), { ...entry('a'), done: 2 }])
  })

  it('counts done images among the ones the project has', () => {
    expect(projectProgress([{ name: 'A1' }, { name: 'A2' }], { A1: 'done', gone: 'done' })).toEqual({ done: 1, total: 2 })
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
      store.update(projectDir, { settings: { ...settings, inputs: { ...settings.inputs, include: ['ZProj'] } } }),
    ).rejects.toThrow(/file grouping or channels/)
    expect(() => store.image(projectDir, 'missing')).toThrow(/no longer part/)
    await expect(store.update(path.join(root, 'other'), {})).rejects.toThrow(/Open the project/)
  })

  it('saves settings that regroup the files, and regroups on reopening', async () => {
    const projectDir = path.join(root, 'project')
    await createProject({ projectDir, dataRoot: root, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    for (const channel of ['DAPI', 'GFP', 'TRITC']) await writeFile(path.join(root, `A1ROI1${channel}.tif`), '')
    const store = new ProjectStore()
    const { file } = await store.open(projectDir)
    const renamed = renameChannel(file.settings, 'GFP', 'Green')
    const settings = { ...renamed, inputs: { ...renamed.inputs, imageName: '{well}_{roi}' } }

    await store.reconfigure(projectDir, { settings, thresholds: { '1': { Green: 30 } }, display: {} })
    const reopened = await store.open(projectDir)
    expect(reopened.grouping?.images.map((image) => image.name)).toEqual(['A1_ROI1'])
    expect(reopened.file.thresholds).toEqual({ '1': { Green: 30 } })
    expect(reopened.file.settings.channels.map((channel) => channel.label)).toContain('Green')
    await expect(
      store.reconfigure(projectDir, { settings: { ...settings, channels: [] }, thresholds: {}, display: {} }),
    ).rejects.toThrow()
  })

  it('opens a project whose images moved, and points it at their new folder', async () => {
    const data = path.join(root, 'plate')
    const projectDir = path.join(root, 'project')
    await mkdir(data)
    for (const channel of ['DAPI', 'GFP', 'TRITC']) await writeFile(path.join(data, `A1ROI1${channel}.tif`), '')
    await createProject({ projectDir, dataRoot: data, name: 'P', settings: BUILT_IN_TEMPLATES[0] })
    const moved = path.join(root, 'moved', 'plate')
    await mkdir(path.dirname(moved))
    await rename(data, moved)

    const store = new ProjectStore()
    const lost = await store.open(projectDir)
    expect(lost.dataRoot).toBeNull()
    expect(lost.grouping).toBeNull()

    await store.reconfigure(projectDir, { settings: lost.file.settings, thresholds: {}, display: {} }, moved)
    const found = await store.open(projectDir)
    expect(found.dataRoot).toBe(moved)
    expect(found.file.dataFolder).toEqual({ relative: path.join('..', 'moved', 'plate'), absolute: moved })
    expect(found.grouping?.images).toHaveLength(1)
  })
})
