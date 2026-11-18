import { describe, expect, it } from 'vitest'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import { groupImages } from './imageGroups'
import { emptyRailMessage, groupHeading, needsCheck, railGroups, railProgress } from './railView'

const image = (name: string, patient: string, sample: string): GroupedImage => ({
  id: name,
  name,
  fields: { patient, sample },
  files: [],
  missing: [],
})

const images = [image('A1ROI1', '1', 'A1'), image('A1ROI2', '1', 'A1'), image('B1ROI1', '2', 'B1')]
const groups = groupImages(images, 'patient')
const statuses = { A1ROI1: 'done' } as const

const listed = (filter: { query: string; unfinishedOnly: boolean }) =>
  railGroups(groups, 'patient', statuses, filter).map((group) => [group.heading, group.images.map((each) => each.name)])

describe('railGroups', () => {
  it('lists every group with its done/total', () => {
    const all = railGroups(groups, 'patient', statuses, { query: '', unfinishedOnly: false })
    expect(all.map((group) => [group.heading, group.done, group.total])).toEqual([
      ['patient 1', 1, 2],
      ['patient 2', 0, 1],
    ])
  })

  it('filters by any part of the name or a field value, ignoring case', () => {
    expect(listed({ query: 'roi2', unfinishedOnly: false })).toEqual([['patient 1', ['A1ROI2']]])
    expect(listed({ query: 'b1', unfinishedOnly: false })).toEqual([['patient 2', ['B1ROI1']]])
    expect(listed({ query: '  ', unfinishedOnly: false })).toHaveLength(2)
  })

  it('hides groups with no match but keeps the whole group counts', () => {
    const [group] = railGroups(groups, 'patient', statuses, { query: 'ROI2', unfinishedOnly: false })
    expect([group.done, group.total]).toEqual([1, 2])
  })

  it('hides finished images when asked', () => {
    expect(listed({ query: '', unfinishedOnly: true })).toEqual([
      ['patient 1', ['A1ROI2']],
      ['patient 2', ['B1ROI1']],
    ])
  })
})

describe('groupHeading', () => {
  it('names the field and value', () => {
    expect(groupHeading('patient', '5')).toBe('patient 5')
    expect(groupHeading('patient', '')).toBe('no patient')
    expect(groupHeading(undefined, '')).toBe('')
  })
})

describe('railProgress', () => {
  it('counts done images', () => {
    expect(railProgress(images, statuses)).toEqual({ text: '1 of 3 done', percent: 33 })
    expect(railProgress([], {})).toEqual({ text: '0 of 0 done', percent: 0 })
  })
})

describe('needsCheck', () => {
  it('marks an image with an unsure outline until it is done', () => {
    const doubtful = new Set(['A1ROI1', 'B1ROI1'])
    expect(images.map((each) => needsCheck(doubtful, statuses, each))).toEqual([false, false, true])
  })
})

describe('emptyRailMessage', () => {
  it('says why nothing is listed', () => {
    expect(emptyRailMessage({ query: ' ROI9 ', unfinishedOnly: true })).toBe('No image matches “ROI9”.')
    expect(emptyRailMessage({ query: '', unfinishedOnly: true })).toBe('Every image is done.')
  })
})
