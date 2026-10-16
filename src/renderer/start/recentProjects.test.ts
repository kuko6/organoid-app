import { describe, expect, it } from 'vitest'
import { donePercent, recentFolder, shortPath } from './recentProjects'

describe('shortPath', () => {
  it('writes paths below home with ~', () => {
    expect(shortPath('/Users/kami/Documents/plate-4', '/Users/kami')).toBe('~/Documents/plate-4')
    expect(shortPath('/Users/kami', '/Users/kami/')).toBe('~')
  })

  it('leaves other paths, including look-alike prefixes', () => {
    expect(shortPath('/Volumes/Lab/Gen5', '/Users/kami')).toBe('/Volumes/Lab/Gen5')
    expect(shortPath('/Users/kamila/x', '/Users/kami')).toBe('/Users/kamila/x')
    expect(shortPath('/Users/kami/x', '')).toBe('/Users/kami/x')
  })
})

describe('recentFolder', () => {
  const entry = { projectDir: '/Volumes/Lab/Gen5/organoid-project', name: 'P', openedAt: '', done: 0, total: 0 }

  it('shows the image folder, falling back to the project folder', () => {
    expect(recentFolder({ ...entry, dataRoot: '/Volumes/Lab/Gen5' }, '/Users/kami')).toBe('/Volumes/Lab/Gen5')
    expect(recentFolder(entry, '/Users/kami')).toBe('/Volumes/Lab/Gen5/organoid-project')
  })
})

describe('donePercent', () => {
  it('rounds, and is 0 for an empty project', () => {
    expect(donePercent({ done: 5, total: 12 })).toBe(42)
    expect(donePercent({ done: 0, total: 0 })).toBe(0)
  })
})
