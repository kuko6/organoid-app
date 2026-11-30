// The Brush tool's sizes: the disc's width in image px, so a stroke reshapes
// an outline the same at any zoom (`useBrushEditing.ts`).

/** The sizes to choose from, finest first, each twice the last. */
export const BRUSH_SIZES = [8, 16, 32, 64, 128] as const

export type BrushSize = (typeof BRUSH_SIZES)[number]

export const DEFAULT_BRUSH_SIZE: BrushSize = 32

export function isBrushSize(value: unknown): value is BrushSize {
  return BRUSH_SIZES.includes(value as BrushSize)
}

/** The next size finer (-1) or broader (1), staying at either end. */
export function stepBrushSize(size: BrushSize, step: -1 | 1): BrushSize {
  const index = BRUSH_SIZES.indexOf(size) + step
  return BRUSH_SIZES[Math.min(BRUSH_SIZES.length - 1, Math.max(0, index))]
}
