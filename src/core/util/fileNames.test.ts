import { describe, expect, it } from 'vitest'
import { fileStem, uniqueFileName } from './fileNames'

describe('fileStem', () => {
  it('lowercases and joins words with dashes', () => {
    expect(fileStem('Patient 3 organoids (Gen5)', 'x')).toBe('patient-3-organoids-gen5')
  })

  it('falls back when nothing usable is left', () => {
    expect(fileStem('***', 'project')).toBe('project')
  })
})

describe('uniqueFileName', () => {
  it('keeps a free name', () => {
    expect(uniqueFileName('a', ['b'])).toBe('a')
  })

  it('numbers a taken name, ignoring case', () => {
    expect(uniqueFileName('a', ['A', 'a-2'])).toBe('a-3')
    expect(uniqueFileName('a', ['A.JSON'], '.json')).toBe('a-2.json')
  })
})
