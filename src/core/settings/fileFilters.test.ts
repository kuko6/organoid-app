import { describe, expect, it } from 'vitest'
import { groupFiles } from '../grouping/groupFiles'
import { addRule, removeRule, ruleCounts, setRule, skipRules } from './fileFilters'
import { BUILT_IN_TEMPLATES } from './templates'

const kami = BUILT_IN_TEMPLATES[0]
const paths = ['A1ROI1_[Confocal DAPI 405,442]_001.tif', 'raw/A1ROI1_[Confocal DAPI 405,442]_001.tif', 'raw/old/x (1).tif', 'notes.txt']

describe('file filters', () => {
  it('suggests skipping the file or any of its folders, escaped', () => {
    expect(skipRules('raw/old/x (1).tif')).toEqual([
      { label: 'Skip this file', rule: '^raw/old/x \\(1\\)\\.tif$' },
      { label: 'Skip the folder raw/old/', rule: '^raw/old/' },
      { label: 'Skip the folder raw/', rule: '^raw/' },
    ])
    expect(skipRules('a.tif')).toHaveLength(1)
  })

  it('skips what the rules catch and says why', () => {
    const settings = addRule(kami, 'exclude', skipRules('raw/old/x (1).tif')[2].rule)
    const result = groupFiles(paths, settings)
    expect(result.ignored).toEqual([
      { path: 'raw/A1ROI1_[Confocal DAPI 405,442]_001.tif', reason: 'excluded' },
      { path: 'raw/old/x (1).tif', reason: 'excluded' },
      { path: 'notes.txt', reason: 'extension' },
    ])
    const included = groupFiles(paths, addRule(kami, 'include', 'DAPI'))
    expect(included.ignored.map((file) => file.reason)).toEqual(['not-included', 'extension'])
  })

  it('adds, edits and removes rules, and counts what each matches', () => {
    let settings = addRule(kami, 'exclude', '^raw/')
    expect(addRule(settings, 'exclude', '^raw/')).toBe(settings)
    settings = addRule(settings, 'exclude', 'DAPI')
    settings = setRule(settings, 'exclude', 1, 'DAPI(')
    expect(ruleCounts(paths, settings, 'exclude')).toEqual([2, Number.NaN])
    expect(ruleCounts(paths, setRule(settings, 'exclude', 1, ''), 'exclude')).toEqual([2, null])
    expect(groupFiles(paths, setRule(settings, 'exclude', 1, '')).ignored).toHaveLength(3)
    settings = removeRule(settings, 'exclude', 0)
    expect(settings.inputs.exclude).toEqual(['DAPI('])
  })
})
