import { OrthographicView } from '@deck.gl/core'
import { DetailView } from '@hms-dbmi/viv'

/**
 * Viv's DetailView hardcodes `controller: true`, so left-drag always pans.
 * While a tool owns left-drag (drawing, dragging a vertex), this variant
 * turns drag-panning off and keeps zooming. Double-click zoom is off too:
 * double-click finishes a polygon. (From the WSI viewer.)
 */
export class InteractiveDetailView extends DetailView {
  private readonly blockDragPan: boolean

  constructor(args: { id: string; width: number; height: number; blockDragPan: boolean }) {
    const { blockDragPan, ...view } = args
    super(view)
    this.blockDragPan = blockDragPan
  }

  getDeckGlView() {
    return new OrthographicView({
      id: this.id,
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
      controller: this.blockDragPan
        ? { dragPan: false, dragRotate: false, scrollZoom: true, doubleClickZoom: false, touchZoom: true, touchRotate: false, keyboard: true }
        : { doubleClickZoom: false },
    })
  }
}
