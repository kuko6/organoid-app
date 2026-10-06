// The viewer's camera: an orthographic view over image-pixel coordinates.

export type ViewState = {
  target: [number, number, number]
  /** log2 screen pixels per image pixel. */
  zoom: number
}

export type Size = { width: number; height: number }

/** Fraction of the viewport left free around a fitted image. */
const FIT_MARGIN = 0.04

/** Centres the image and zooms so all of it is visible. */
export function fitViewState(image: Size, viewport: Size): ViewState {
  const scale = Math.min(viewport.width / image.width, viewport.height / image.height)
  return {
    target: [image.width / 2, image.height / 2, 0],
    zoom: Math.log2(scale * (1 - FIT_MARGIN)),
  }
}

/**
 * deck.gl 9.3+ OrthographicView states carry per-axis `zoomX`/`zoomY` and
 * ignore the scalar `zoom` whenever those are present (still true in 9.4).
 * Every state coming out of deck is normalised back to a scalar zoom so the
 * rest of the app has one camera shape; deck re-derives the per-axis fields
 * from it on the way back in.
 */
export function normalizeOrthoViewState(viewState: object): ViewState {
  const candidate = viewState as Partial<ViewState> & { zoomX?: number; zoomY?: number }
  const zoom = Math.min(
    candidate.zoomX ?? candidate.zoom ?? 0,
    candidate.zoomY ?? candidate.zoom ?? 0,
  )
  const [x = 0, y = 0] = candidate.target ?? []
  return { target: [x, y, 0], zoom }
}
