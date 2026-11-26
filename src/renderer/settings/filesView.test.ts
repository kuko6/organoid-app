import { describe, expect, it } from 'vitest'
import { groupFiles } from '../../core/grouping/groupFiles'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { absentChannels, groupingNotice, imageNameExample, needsPattern, readingSummary } from './filesView'

const gen5 = BUILT_IN_TEMPLATES[0]
const CHANNELS = ['Bright Field', 'Confocal DAPI 405,442', 'Confocal GFP 469,525', 'Confocal TRITC 556,600']
const files = (well: string, channels = CHANNELS) => channels.map((name) => `${well}ROI1_01_1_1_[${name}]_001.tif`)

describe('absentChannels', () => {
  it('names the channels no file has, e.g. when their files are skipped', () => {
    const someChannels = CHANNELS.slice(0, 2)
    expect(absentChannels(groupFiles([...files('A1', someChannels), ...files('B2', someChannels)], gen5), gen5)).toEqual(['GFP', 'TRITC'])
    expect(absentChannels(groupFiles([...files('A1'), ...files('B2', someChannels)], gen5), gen5)).toEqual([])
    expect(absentChannels(groupFiles([], gen5), gen5)).toEqual([])
  })
})

describe('groupingNotice', () => {
  it('says all is well, naming the channels', () => {
    const notice = groupingNotice(groupFiles([...files('A1'), ...files('B2'), 'notes.txt'], gen5))
    expect(notice).toEqual({
      kind: 'success',
      title: '8 files make 2 images, all complete',
      text: 'Each image has BF, DAPI, GFP and TRITC. 1 file skipped by the file types or rules.',
    })
  })

  it('warns about incomplete images', () => {
    const notice = groupingNotice(groupFiles([...files('A1'), ...files('B2', CHANNELS.slice(0, 2))], gen5))
    expect(notice.kind).toBe('warning')
    expect(notice.title).toBe('6 files make 2 images, 1 complete')
    expect(notice.text).toBe('1 problem to look at below. No files were skipped.')
  })

  it('is an error when nothing matches', () => {
    expect(groupingNotice(groupFiles(['other.tif'], gen5)).title).toBe('The pattern matches none of the files')
  })
})

describe('imageNameExample', () => {
  it('shows which field values make the name', () => {
    const [image] = groupFiles(files('A1'), gen5).images
    expect(imageNameExample(gen5, image)).toBe(`A1 and ROI1 make ${image.name}.`)
    expect(imageNameExample(gen5, undefined)).toBeNull()
  })
})

describe('groupingNotice with optional channels', () => {
  it('names only the channels every image has', () => {
    const notice = groupingNotice(groupFiles([...files('A1'), ...files('B2', CHANNELS.slice(1))], gen5))
    expect(notice.text).toBe('Each image has DAPI, GFP and TRITC. No files were skipped.')
  })
})

describe('the pattern fold', () => {
  it('opens when the pattern needs a look, and says what it reads', () => {
    expect(needsPattern({ result: groupFiles(files('A1'), gen5) })).toBe(false)
    expect(needsPattern({ result: groupFiles([...files('A1'), 'odd.tif'], gen5) })).toBe(true)
    expect(needsPattern({ result: groupFiles([], gen5) })).toBe(true)
    expect(needsPattern({ error: 'Invalid regular expression' })).toBe(true)
    expect(readingSummary(gen5)).toBe('well and roi from each file name. Open to change the pattern.')
  })
})

