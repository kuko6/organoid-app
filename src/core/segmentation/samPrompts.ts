import { distance, nearestEdge, pointInPolygon } from '../annotations/geometry'
import type { Point } from '../annotations/types'
import type { CoarseMask } from './objectCandidates'
import type { PromptPoint, Prompts } from './prompts'

// SAM's prompt handling, as SamPredictor and if-analysis' sam_prompt_worker
// do it. SAM puts pixel centres at integer coordinates; the viewer puts them
// at +0.5, so prompts shift by half a pixel on the way in.

type Size = { width: number; height: number }

const PIXEL_CENTRE = 0.5
/** Side of the decoder's low-resolution masks, which it also takes back as `mask_input`. */
export const LOW_RES_SIDE = 256

/**
 * How many image px one pixel of the model's mask covers. The decoder draws
 * every mask on a `LOW_RES_SIDE` grid over the image's longest side and only
 * interpolates it up to the image, so an outline's detail below this size is
 * the grid's, not the object's: on a 1960 px image, 7.7 px. Never under one
 * image pixel, which is the grid the mask is finally cut on.
 */
export function maskCell(original: Size): number {
  return Math.max(1, Math.max(original.width, original.height) / LOW_RES_SIDE)
}
/** SAM's point labels. */
const LABEL = { negative: 0, positive: 1, boxTopLeft: 2, boxBottomRight: 3, padding: -1 } as const

/** Python's round(): halves go to the even neighbour. */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value)
  const fraction = value - floor
  if (fraction < 0.5) return floor
  if (fraction > 0.5) return floor + 1
  return floor % 2 === 0 ? floor : floor + 1
}

/**
 * Decoder point inputs: the points, then the box corners or, without a box,
 * SAM's padding point. Coordinates are scaled to the resized model input.
 */
export function decoderPoints(prompts: Prompts, original: Size, input: Size) {
  const scaleX = input.width / original.width
  const scaleY = input.height / original.height
  const coords: number[] = []
  const labels: number[] = []
  const add = (x: number, y: number, label: number) => {
    coords.push((x - PIXEL_CENTRE) * scaleX, (y - PIXEL_CENTRE) * scaleY)
    labels.push(label)
  }
  for (const point of prompts.points) add(point.x, point.y, point.positive ? LABEL.positive : LABEL.negative)
  if (prompts.box) {
    const [ax, ay, bx, by] = prompts.box
    add(Math.min(ax, bx), Math.min(ay, by), LABEL.boxTopLeft)
    add(Math.max(ax, bx), Math.max(ay, by), LABEL.boxBottomRight)
  } else {
    coords.push(0, 0)
    labels.push(LABEL.padding)
  }
  return { coords: Float32Array.from(coords), labels: Float32Array.from(labels), count: labels.length }
}

/**
 * The order in which to try the decoder's masks, following SAM itself: one
 * click is ambiguous, so its three multimask candidates compete on score;
 * with more prompts SAM means its single-mask token to be used
 * (SamOnnxModel.select_masks switches the same way: more than two decoder
 * points, counting the padding point and box corners). The other masks follow
 * as fallbacks. (if-analysis' batch prompts always pick among tokens 1-3;
 * interactive prompts follow SAM.)
 */
export function candidateOrder(
  decoderPointCount: number,
  scores: Float32Array,
  tokens: { multimask: readonly number[]; single: number },
): number[] {
  const byScore = [...tokens.multimask].sort((a, b) => scores[b] - scores[a])
  return decoderPointCount > 2 ? [tokens.single, ...byScore] : [...byScore, tokens.single]
}

/**
 * Every token, the mask agreeing best with `references` first (their mean
 * IoU; ties keep the given order). For prompts made without clicks (Outline
 * all images) the located shapes say which of SAM's readings is meant: the
 * dark core, the whole spheroid or more. IoU on each reference's grid, each
 * cell judged by the mask at its centre pixel.
 */
export function overlapOrder(
  masks: Float32Array,
  tokens: readonly number[],
  options: { threshold: number; width: number; height: number; references: readonly CoarseMask[] },
): number[] {
  const { threshold, width, height, references } = options
  const plane = width * height
  const overlap = (token: number, reference: CoarseMask) => {
    let both = 0
    let either = 0
    for (let gy = 0; gy < reference.height; gy++) {
      const y = Math.min(height - 1, Math.floor((gy + 0.5) * reference.scale))
      for (let gx = 0; gx < reference.width; gx++) {
        const x = Math.min(width - 1, Math.floor((gx + 0.5) * reference.scale))
        const inside = masks[token * plane + y * width + x] > threshold
        const expected = reference.data[gy * reference.width + gx] === 1
        if (inside && expected) both += 1
        if (inside || expected) either += 1
      }
    }
    return either === 0 ? 0 : both / either
  }
  const agreement = (token: number) =>
    references.reduce((sum, reference) => sum + overlap(token, reference), 0) / Math.max(1, references.length)
  return tokens
    .map((token) => ({ token, agreement: agreement(token) }))
    .sort((a, b) => b.agreement - a.agreement)
    .map(({ token }) => token)
}

/**
 * The first candidate that agrees with every point (positives inside,
 * negatives outside); failing that, the one that disagrees with the fewest,
 * so a click the model can't honour yields the closest outline instead of
 * none; ties go to the earlier candidate. `masks` holds logits, one width × height plane per decoder token.
 */
export function chooseMask(
  masks: Float32Array,
  candidates: readonly number[],
  options: { threshold: number; width: number; height: number; points: readonly PromptPoint[] },
): { token: number; disagreements: number } {
  const { threshold, width, height, points } = options
  const plane = width * height
  let best = { token: candidates[0], disagreements: Infinity }
  for (const token of candidates) {
    const disagreements = points.filter((point) => {
      const x = roundHalfEven(point.x - PIXEL_CENTRE)
      const y = roundHalfEven(point.y - PIXEL_CENTRE)
      return (masks[token * plane + y * width + x] > threshold) !== point.positive
    }).length
    if (disagreements < best.disagreements) best = { token, disagreements }
    if (disagreements === 0) break
  }
  return best
}

/**
 * A click this close to the outline (px) counts as honoured either way: the
 * outline is the mask's edge simplified (1 px) and moved to its area (≤1 px),
 * and masks often end right at a − click.
 */
const CLICK_TOLERANCE = 2

/** Clicks an outline doesn't honour: + points left outside it, − points inside it. */
export type UnmetPoints = { positive: number; negative: number }

/**
 * Counted on the finished outline, not the model's mask, so it says what the
 * person sees: the outline keeps one piece of the mask, has no holes and
 * stays out of other objects, each of which can drop or swallow a click the
 * mask itself agreed with.
 */
export function unmetPoints(points: readonly PromptPoint[], outline: readonly Point[]): UnmetPoints {
  const unmet: UnmetPoints = { positive: 0, negative: 0 }
  for (const { x, y, positive } of points) {
    const point: Point = [x, y]
    if (pointInPolygon(point, outline) === positive) continue
    const edge = nearestEdge(point, outline)
    if (edge && distance(point, edge.projected) <= CLICK_TOLERANCE) continue
    unmet[positive ? 'positive' : 'negative'] += 1
  }
  return unmet
}

/** The chosen token's plane as a binary mask. */
export function binaryMask(masks: Float32Array, token: number, threshold: number, width: number, height: number) {
  const plane = width * height
  const data = new Uint8Array(plane)
  for (let index = 0; index < plane; index++) data[index] = masks[token * plane + index] > threshold ? 1 : 0
  return { data, width, height }
}

/** Points must fall on the image; SAM rejects anything else. */
export function validatePrompts(prompts: Prompts, size: Size): void {
  const outside = prompts.points.some(
    ({ x, y }) => x < 0 || y < 0 || x >= size.width || y >= size.height,
  )
  if (outside) throw new Error('Every point must lie on the image.')
  if (prompts.points.length === 0 && !prompts.box) throw new Error('Add a point or a box first.')
}
