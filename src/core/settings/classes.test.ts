import { describe, expect, it } from 'vitest'
import { defaultClassName, isMeasuredClass, measuredObjects, toggledExclusion } from './classes'
import { loadSettings } from './schema'
import { BUILT_IN_TEMPLATES } from './templates'

const kami = BUILT_IN_TEMPLATES[0]
const { classes } = kami.segmentation

describe('object classes', () => {
  it('measures every class but the unmeasured ones, and classes it does not know', () => {
    expect(defaultClassName(classes)).toBe('Organoid')
    expect(isMeasuredClass(classes, 'Excluded')).toBe(false)
    expect(isMeasuredClass(classes, 'Tumor')).toBe(true)
    const objects = [{ class: 'Organoid' }, { class: 'Excluded' }, { class: 'Tumor' }]
    expect(measuredObjects(objects, classes)).toEqual([{ class: 'Organoid' }, { class: 'Tumor' }])
  })

  it('switches between the first measured and the first unmeasured class', () => {
    expect(toggledExclusion(classes, 'Organoid')).toBe('Excluded')
    expect(toggledExclusion(classes, 'Excluded')).toBe('Organoid')
    expect(toggledExclusion([classes[0]], 'Organoid')).toBeNull()
  })

  it('migrates version 5 class names, adding Excluded unless the name is taken', () => {
    const v5 = (names: string[]) => ({ ...kami, version: 5, segmentation: { ...kami.segmentation, classes: names } })
    expect(loadSettings(v5(['Organoid'])).segmentation.classes).toEqual(classes)
    expect(loadSettings(v5(['Excluded', 'Organoid'])).segmentation.classes.map((each) => each.name)).toEqual([
      'Excluded',
      'Organoid',
    ])
  })

  it('rejects repeated names and settings where nothing is measured', () => {
    const withClasses = (list: unknown[]) => ({ ...kami, segmentation: { ...kami.segmentation, classes: list } })
    expect(() => loadSettings(withClasses([classes[0], classes[0]]))).toThrow()
    expect(() => loadSettings(withClasses([classes[1]]))).toThrow()
  })
})
