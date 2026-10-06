import { describe, expect, it } from 'vitest'
import type { LoadedImage } from '../../core/images/types'
import type { ChannelSettings } from '../../core/settings/schema'
import { patchChannel, resolveChannels, soloChannel } from './channelDisplay'

const channel = (label: string) => ({
  label,
  sourceName: null,
  data: new Uint16Array(1),
  range: [0, 1000] as [number, number],
  autoContrast: [10, 900] as [number, number],
})

const image: LoadedImage = {
  id: 'a',
  width: 1,
  height: 1,
  pixelType: 'Uint16',
  channels: [channel('DAPI'), channel('GFP'), channel('Unknown')],
}

const settings: ChannelSettings[] = [
  { match: 'dapi', label: 'DAPI', color: '#0000ff', visible: true, required: true, roles: [] },
  { match: 'gfp', label: 'GFP', color: '#00ff00', visible: false, required: true, roles: [] },
]

describe('channel display', () => {
  it('uses the image min/max as the neutral window for floats', () => {
    const float: LoadedImage = { ...image, pixelType: 'Float32' }
    expect(resolveChannels(float, settings, {})[0].contrast).toEqual([0, 1000])
  })

  it('prefers saved state, then settings, then fallbacks', () => {
    const views = resolveChannels(image, settings, { DAPI: { color: '#ffffff', contrast: [1, 2] } })
    expect(views.map((view) => [view.color, view.visible])).toEqual([
      ['#ffffff', true],
      ['#00ff00', false],
      [expect.stringMatching(/^#/), true],
    ])
    // A saved window wins; otherwise the full 16-bit range, never the auto suggestion.
    expect(views.map((view) => view.contrast)).toEqual([
      [1, 2],
      [0, 65_535],
      [0, 65_535],
    ])
    expect(views[1].autoContrast).toEqual([10, 900])
  })

  it('patches one channel and returns contrast to the full range with null', () => {
    const fixed = patchChannel({}, 'GFP', { contrast: [5, 50], visible: true })
    expect(fixed).toEqual({ GFP: { contrast: [5, 50], visible: true } })
    expect(patchChannel(fixed, 'GFP', { contrast: null })).toEqual({ GFP: { visible: true } })
  })

  it('solos a channel, and soloing it again shows all', () => {
    const views = resolveChannels(image, settings, {})
    const soloed = soloChannel({}, views, 2)
    const soloViews = resolveChannels(image, settings, soloed)
    expect(soloViews.map((view) => view.visible)).toEqual([false, false, true])
    const restored = resolveChannels(image, settings, soloChannel(soloed, soloViews, 2))
    expect(restored.map((view) => view.visible)).toEqual([true, true, true])
  })
})
