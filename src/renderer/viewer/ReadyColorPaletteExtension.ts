import { ColorPaletteExtension } from '@hms-dbmi/viv'
import type { Layer, UpdateParameters } from '@deck.gl/core'

type ChannelLayerProps = {
  selections?: readonly unknown[]
  channelData?: { data?: readonly unknown[] }
}

// Copied from the WSI viewer. While a new image loads, Viv keeps drawing the
// previous image's textures but already has the new selections; it fills
// texture slots it lacks with channel 0. When the new image has more channels
// than the old one, those extra slots would show channel 0 in another
// channel's colour. This blacks out their palette entries until the data
// arrives (Viv's own palette update restores them).
export class ReadyColorPaletteExtension extends ColorPaletteExtension {
  static extensionName = 'ReadyColorPaletteExtension'

  updateState(this: Layer<ChannelLayerProps>, params: UpdateParameters<Layer<ChannelLayerProps>>) {
    ColorPaletteExtension.prototype.updateState.call(this, params)

    const { channelData, selections } = this.props
    if (!channelData) return // Composite layers have no channel textures.
    const available = channelData.data?.length ?? 0
    const requested = selections?.length ?? 0
    if (available >= requested) return

    const colors: Record<string, [number, number, number]> = {}
    for (let index = available; index < requested; index++) {
      colors[`color${index}`] = [0, 0, 0]
    }
    for (const model of this.getModels()) {
      model.shaderInputs.setProps({ colorPaletteModule: colors })
    }
  }
}
