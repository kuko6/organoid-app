import { describe, expect, it } from 'vitest'
import { groupFiles } from '../../core/grouping/groupFiles'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { channelFileCounts, seenChannelTexts } from './channelsView'

const gen5 = BUILT_IN_TEMPLATES[0]
const file = (well: string, channel: string) => `${well}ROI1_01_1_1_[${channel}]_001.tif`
const result = groupFiles(
  [
    ...['A1', 'B2'].flatMap((well) => [file(well, 'Confocal DAPI 405,442'), file(well, 'Confocal GFP 469,525')]),
    file('A1', 'Cy5 647'),
  ],
  gen5,
)

describe('channelFileCounts', () => {
  it('counts the files of each channel', () => {
    expect(Object.fromEntries(channelFileCounts(result))).toEqual({ DAPI: 2, GFP: 2 })
  })
})

describe('seenChannelTexts', () => {
  it('lists each channel text with its channel, the commonest first', () => {
    expect(seenChannelTexts(result).map(({ label, files }) => [label, files])).toEqual([
      ['DAPI', 2],
      ['GFP', 2],
      [null, 1],
    ])
  })
})
