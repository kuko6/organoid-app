import { OrthographicViewport } from '@deck.gl/core'
import { DETAIL_VIEW_ID, VivViewer } from '@hms-dbmi/viv'
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import type { LoadedImage } from '../../core/images/types'
import { InteractiveDetailView } from './InteractiveDetailView'
import type { ViewerOverlay } from './overlay'
import { BLANK_SOURCE, createPixelSource } from './pixelSource'
import { ReadyColorPaletteExtension } from './ReadyColorPaletteExtension'
import { fitViewState, normalizeOrthoViewState, type Size, type ViewState } from './viewState'

/** How one channel is drawn. */
export type ChannelLayer = {
  color: [number, number, number]
  /** Display window in pixel values. */
  contrast: [number, number]
  visible: boolean
}

export type ImageViewerHandle = {
  /** Centres the image and zooms to show all of it. */
  fit(): void
}

/**
 * The one image viewer. It stays mounted for the app's lifetime and swaps
 * sources instead of remounting: creating and destroying deck/luma canvases
 * leaks GPU resources (seen in the WSI viewer).
 *
 * Switching to an image of the same size keeps the camera, so the same spot
 * can be compared across images; a different size fits the new image.
 */
export function ImageViewer(props: {
  image: LoadedImage | null
  /** One entry per image channel, in the image's channel order. */
  channels: ChannelLayer[]
  /** Tool layers and pointer handlers drawn over the image. */
  overlay?: ViewerOverlay
  ref?: Ref<ImageViewerHandle>
}) {
  const { image, overlay } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const size = useElementSize(containerRef)
  const [viewState, setViewState] = useState<ViewState | null>(null)
  // deck's controller is moving the camera (not a tool drag): CSS shows a
  // grabbing hand, since VivViewer's own cursor is overridden (see app.css).
  const [panning, setPanning] = useState(false)
  const shownSize = useRef<Size | null>(null)

  useImperativeHandle(
    props.ref,
    () => ({
      fit() {
        if (image && size) setViewState(fitViewState(image, size))
      },
    }),
    [image, size],
  )

  useLayoutEffect(() => {
    if (!image || !size) return
    const previous = shownSize.current
    shownSize.current = { width: image.width, height: image.height }
    if (previous?.width === image.width && previous.height === image.height) return
    setViewState(fitViewState(image, size))
  }, [image, size])

  // Both stay identical while only colours, windows or visibility change:
  // Viv re-reads pixels whenever the source or the selections array changes.
  const source = useMemo(() => (image ? createPixelSource(image) : BLANK_SOURCE), [image])
  const selections = useMemo(
    () => (image ? image.channels.map((_, c) => ({ t: 0, c, z: 0 })) : []),
    [image],
  )
  const extensions = useMemo(() => [new ReadyColorPaletteExtension()], [])
  const blockDragPan = overlay?.blockDragPan ?? false
  const view = useMemo(
    () =>
      size
        ? new InteractiveDetailView({ id: DETAIL_VIEW_ID, width: size.width, height: size.height, blockDragPan })
        : null,
    [size, blockDragPan],
  )

  const shown = image ? props.channels : []
  const layerProps = {
    loader: [source],
    selections,
    colors: shown.map((channel) => channel.color),
    contrastLimits: shown.map((channel) => channel.contrast),
    channelsVisible: shown.map((channel) => channel.visible),
    extensions,
    pickable: false,
  }

  return (
    <div
      className={['image-viewer', overlay?.className, panning && 'is-panning'].filter(Boolean).join(' ')}
      ref={containerRef}
      onContextMenu={(event) => {
        event.preventDefault()
        if (!overlay?.onContextMenu || !viewState || !size) return
        const bounds = event.currentTarget.getBoundingClientRect()
        const viewport = new OrthographicViewport({ ...size, target: viewState.target, zoom: viewState.zoom })
        const [x, y] = viewport.unproject([event.clientX - bounds.left, event.clientY - bounds.top])
        overlay.onContextMenu([x, y])
      }}
    >
      {view && (
        <VivViewer
          layerProps={[layerProps]}
          views={[view]}
          viewStates={[{ ...(viewState ?? { target: [0, 0, 0], zoom: 0 }), id: DETAIL_VIEW_ID }]}
          onViewStateChange={({ viewState: next }: { viewState: object }) => {
            setViewState(normalizeOrthoViewState(next))
          }}
          deckProps={{
            // deck.gl 9.3.4+ (#10384) delays onClick by the double-click
            // window while double-click zoom is on. InteractiveDetailView
            // turns that zoom off, which may already avoid the delay in 9.4;
            // recognising clicks at once is harmless either way.
            eventRecognizerOptions: { click: { interval: 1 } },
            onInteractionStateChange: (state: { isPanning?: boolean }) => setPanning(Boolean(state.isPanning)),
            layers: image ? (overlay?.layers ?? []) : [],
            onClick: overlay?.onClick,
            onHover: overlay?.onHover,
            onDragStart: overlay?.onDragStart,
            onDrag: overlay?.onDrag,
            onDragEnd: overlay?.onDragEnd,
          }}
          // Viv defaults to device pixels, which quadruples texture memory on
          // Retina screens for no visible gain at microscopy zoom levels.
          // @ts-expect-error VivViewer accepts useDevicePixels but omits it from its types
          useDevicePixels={false}
        />
      )}
    </div>
  )
}

/** The element's size in CSS pixels, or null before the first measurement. */
function useElementSize(ref: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const update = (width: number, height: number) => {
      const next = { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
      setSize((current) =>
        current?.width === next.width && current.height === next.height ? current : next,
      )
    }
    const bounds = element.getBoundingClientRect()
    update(bounds.width, bounds.height)
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width, entry.contentRect.height))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}
