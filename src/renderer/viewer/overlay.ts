import { DETAIL_VIEW_ID } from '@hms-dbmi/viv'
import type { Layer } from '@deck.gl/core'
import type { Point } from '../../core/annotations/types'

// What tools draw over the image and how they receive pointer input. The
// viewer stays tool-agnostic: it renders `layers` and forwards deck.gl's
// pointer callbacks.

/** deck.gl picking info, narrowed to what tools use. Coordinates are image pixels. */
export type PointerInfo<T = unknown> = {
  coordinate?: number[] | null
  /** Screen position in the canvas, CSS pixels. */
  x?: number
  y?: number
  object?: T | null
  /** The view under the pointer; turns screen positions into image ones. */
  viewport?: { unproject: (position: number[]) => number[] } | null
}

export type InteractionEvent = { srcEvent?: Event }

export type ViewerOverlay = {
  layers: Layer[]
  /** Left-drag draws or edits instead of panning (scroll zoom keeps working). */
  blockDragPan: boolean
  /** Extra classes on the viewer element, e.g. for cursors. */
  className?: string
  onClick?: (info: PointerInfo, event: InteractionEvent) => void
  onHover?: (info: PointerInfo) => void
  onDragStart?: (info: PointerInfo, event: InteractionEvent) => void
  onDrag?: (info: PointerInfo, event: InteractionEvent) => void
  onDragEnd?: (info: PointerInfo, event: InteractionEvent) => void
  /**
   * Right-click at an image point. deck.gl doesn't report right-clicks, so the
   * viewer converts the DOM contextmenu event itself.
   */
  onContextMenu?: (point: Point) => void
}

/**
 * Overlay layer ids must contain the view's tag: VivViewer's layerFilter
 * draws a layer only in views whose `-#<view id>#` appears in its id (Viv's
 * own getVivId, which the package doesn't export).
 */
export function overlayLayerId(name: string): string {
  return `${name}-#${DETAIL_VIEW_ID}#`
}

export function pointOf(info: PointerInfo): Point | null {
  const [x, y] = info.coordinate ?? []
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
}

/** Screen position, from deck's info or the DOM event as a fallback. */
export function screenPointOf(info: PointerInfo, event: InteractionEvent): Point | null {
  if (Number.isFinite(info.x) && Number.isFinite(info.y)) return [info.x!, info.y!]
  const source = event.srcEvent as { clientX?: number; clientY?: number } | undefined
  if (Number.isFinite(source?.clientX) && Number.isFinite(source?.clientY)) return [source!.clientX!, source!.clientY!]
  return null
}

/**
 * How many image pixels one CSS pixel covers under the pointer (below 1
 * when zoomed in); null when deck.gl gave no view.
 */
export function imagePixelsPerScreenPixel(info: PointerInfo): number | null {
  const { viewport, x, y } = info
  if (!viewport || !Number.isFinite(x) || !Number.isFinite(y)) return null
  const size = Math.abs(viewport.unproject([x! + 1, y!])[0] - viewport.unproject([x!, y!])[0])
  return Number.isFinite(size) && size > 0 ? size : null
}

export function isSecondaryButton(event: InteractionEvent): boolean {
  const source = event.srcEvent as { button?: number; buttons?: number } | undefined
  return source?.button === 2 || (typeof source?.buttons === 'number' && (source.buttons & 2) !== 0)
}

export function hasAltKey(event: InteractionEvent): boolean {
  return Boolean((event.srcEvent as { altKey?: boolean } | undefined)?.altKey)
}

/** Stops deck and the browser from treating the event as navigation or a page click. */
export function claim(event: InteractionEvent): void {
  event.srcEvent?.preventDefault()
  event.srcEvent?.stopPropagation()
}
