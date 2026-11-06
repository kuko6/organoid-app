import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listProjects, projectsOfData, RecentProjects, type RecentProject } from './recents'

let root: string

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'organoid-recents-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const entry = (projectDir: string, dataRoot?: string): RecentProject => ({
  projectDir,
  dataRoot,
  name: projectDir,
  openedAt: '2026-10-22T00:00:00.000Z',
  done: 0,
  total: 1,
})

describe('RecentProjects', () => {
  it('drops the oldest projects beyond 20, but never library ones', async () => {
    const recents = new RecentProjects(path.join(root, 'recent.json'), (dir) => dir.startsWith('/lib/'))
    await recents.touch(entry('/lib/kept'))
    for (let n = 0; n < 25; n++) await recents.touch(entry(`/other/${n}`))
    const dirs = (await recents.list()).map((item) => item.projectDir)
    expect(dirs).toHaveLength(21)
    expect(dirs).toContain('/lib/kept')
    expect(dirs).not.toContain('/other/0')
  })
})

describe('listProjects', () => {
  const inLibrary = (dir: string) => dir.startsWith('/lib/')

  it('lists recent projects first, then library ones not among them by name, without progress', () => {
    const { projects: listed } = listProjects(
      [entry('/lib/a'), entry('/data/old')],
      [
        { projectDir: '/lib/c', name: 'C' },
        { projectDir: '/lib/a', name: 'A' },
        { projectDir: '/lib/b', name: 'B' },
      ],
      inLibrary,
      new Set(['/lib/a', '/data/old']),
    )
    expect(listed.map((item) => [item.projectDir, item.inLibrary])).toEqual([
      ['/lib/a', true],
      ['/data/old', false],
      ['/lib/b', true],
      ['/lib/c', true],
    ])
    expect(listed[2].done).toBeUndefined()
  })

  it('forgets library projects deleted in Finder, and marks other gone ones missing', () => {
    const { projects, forget } = listProjects([entry('/lib/deleted'), entry('/Volumes/Lab/p')], [], inLibrary, new Set())
    expect(forget).toEqual(['/lib/deleted'])
    expect(projects).toEqual([{ ...entry('/Volumes/Lab/p'), inLibrary: false, missing: true }])
  })
})

describe('projectsOfData', () => {
  const inLibrary = (dir: string) => dir.startsWith('/lib/')

  it('matches the data folder however its path is written', () => {
    const { projects } = listProjects(
      [entry('/lib/a', '/data/plate/'), entry('/lib/b', '/data/other'), entry('/x/c', '/data/plate')],
      [],
      inLibrary,
      new Set(['/lib/a', '/lib/b']),
    )
    // /x/c can't be found, so it isn't offered.
    expect(projectsOfData(projects, '/data/plate').map((item) => item.projectDir)).toEqual(['/lib/a'])
  })
})
