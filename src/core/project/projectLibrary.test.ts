import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { createProject } from './projectFile'
import { describeProject, ProjectLibrary } from './projectLibrary'

let root: string
let library: ProjectLibrary

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'organoid-library-'))
  library = new ProjectLibrary(path.join(root, 'projects'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const create = async (projectDir: string, name: string) =>
  createProject({ projectDir, dataRoot: path.join(root, 'plate'), name, settings: BUILT_IN_TEMPLATES[0] })

describe('ProjectLibrary', () => {
  it('names new folders after the project, numbered when taken', async () => {
    const first = await library.newProjectDir(null, 'Plate 1')
    expect(first).toBe(path.join(library.dir, 'plate-1'))
    await create(first, 'Plate 1')
    expect(await library.newProjectDir(null, 'PLATE 1')).toBe(path.join(library.dir, 'plate-1-2'))
  })

  it('puts the folder in a chosen parent instead', async () => {
    const parent = path.join(root, 'Desktop')
    await mkdir(path.join(parent, 'plate-1'), { recursive: true })
    expect(await library.newProjectDir(parent, 'Plate 1')).toBe(path.join(parent, 'plate-1-2'))
  })

  it('knows its own projects', () => {
    expect(library.contains(path.join(library.dir, 'a'))).toBe(true)
    expect(library.contains(path.join(library.dir, 'a', 'b'))).toBe(false)
    expect(library.contains(path.join(root, 'elsewhere'))).toBe(false)
  })

  it('lists projects, leaving out folders that are not', async () => {
    expect(await library.list()).toEqual([])
    await create(path.join(library.dir, 'b'), 'B')
    await mkdir(path.join(library.dir, 'empty'), { recursive: true })
    await mkdir(path.join(library.dir, 'broken'), { recursive: true })
    await writeFile(path.join(library.dir, 'broken', 'project.json'), '{')
    expect(await library.list()).toEqual([
      { projectDir: path.join(library.dir, 'b'), dataRoot: path.join(root, 'plate'), name: 'B' },
    ])
  })
})

describe('describeProject', () => {
  it('reads an old project inside its data folder, and null where there is none', async () => {
    const legacy = path.join(root, 'plate', 'organoid-project')
    await create(legacy, 'Old')
    expect(await describeProject(legacy)).toMatchObject({ name: 'Old', projectDir: legacy })
    expect(await describeProject(path.join(root, 'nothing'))).toBeNull()
  })
})
