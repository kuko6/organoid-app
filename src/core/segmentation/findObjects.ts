import { pointInPolygon } from '../annotations/geometry'
import type { Point } from '../annotations/types'
import type { PixelArray } from '../images/types'
import type { Settings } from '../settings/schema'
import {
  deepestCell,
  intersectionOverUnion,
  objectCandidates,
  outlineCells,
  type Candidate,
  type CoarseMask,
} from './objectCandidates'
import type { PromptPoint, Prompts } from './prompts'
import type { Embedding, SegmentOptions, SegmentResult } from './samModel'

// Outline all images, for one image: its objects found and outlined without
// clicks. objectCandidates.ts locates them on the model's input channel; the
// model then outlines each from the prompts a person would give it, a box
// around the piece and a + point deep inside, and from the + point alone, and
// of all its readings the one agreeing best with where the object's outline
// is expected wins (samPrompts.ts overlapOrder). That is the located piece
// grown by the rim it misses, and, when the project names a channel to
// compare with (settings.segmentation.find.compare, e.g. a nuclear stain),
// that channel's piece of the same object too.
//
// On the 40 reference spheroids (#26B0551282, bright field) the box and click
// alone matched the hand outlines at IoU 0.964 on average (median 0.975; two
// people agree at 0.976): where they went wrong the box let the outline spill
// past the spheroid, and the click alone was right. Trying both and keeping
// the better-agreeing outline gives 0.970 (0.915 at worst); comparing with
// DAPI as well, 0.973 (0.918 at worst), no image more than 0.005 worse than
// without it.
//
// Then, as a person would, up to three correction clicks where the outline
// is far off every expected shape (correctionClick), each kept only if the
// outline agrees better with them. They fixed the worst outlines (G5 0.918 →
// 0.963, B1 +0.014 to +0.029, C3 +0.022 without DAPI): 0.972 without DAPI
// (0.934 at worst, D4 0.012 worse), 0.974 with it (0.922 at worst, none more
// than 0.005 worse). E5's lobe and notch they don't fix: a click there makes
// the model's outline worse, so it is undone.

/**
 * Padding of the box around a located piece, as a share of its size
 * (if-analysis' DEFAULT_SAM_BOX_PADDING). Pieces miss an object's paler rim;
 * on the reference spheroids this much contained every hand outline.
 */
export const BOX_PADDING = 0.125
/**
 * Mean IoU with the expected shapes below which an outline is doubtful,
 * worth a closer look ("!" in the image list). The reference spheroids'
 * finished outlines agree at 0.93-0.98; the one under 0.9 before its
 * correction clicks (G5, 0.89 with DAPI) was the furthest from its hand
 * outline.
 */
export const DOUBTFUL_BELOW = 0.9
/**
 * A piece in the compared channel is the same object as a located one when
 * they overlap this much (IoU on the grid). The same spheroid in bright field
 * and DAPI overlaps at about 0.9; debris and loose cells elsewhere, not at all.
 */
const SAME_OBJECT = 0.5
/**
 * How deep (grid cells, about 46 px on a 1960 px image) a part the outline
 * gets wrong must be for a correction click: shallower differences are the
 * coarse shapes' own wobble. On the reference spheroids 4 and 5 also clicked
 * where it made outlines worse.
 */
export const CORRECTION_DEPTH = 6
/** At most this many correction clicks per object: the reference spheroids never needed more than two. */
const MAX_CORRECTIONS = 3
/** At most this many objects per image, so a noisy channel can't keep the model busy for minutes. */
const MAX_OBJECTS = 100

export type FindSettings = Settings['segmentation']['find']

export type FoundObject = {
  points: Point[]
  /** The prompts the outline came from, kept with the object like a clicked outline's. */
  prompts: Prompts
  score: number
  /** The outline and where it was expected disagree: worth a closer look. */
  doubtful: boolean
}

export type FindOptions = {
  find: FindSettings
  /** As settings.segmentation.smoothing: in pixels of the model's mask. */
  smoothing: number
  /** The overlap rule: with "clip" outlines stay out of each other. */
  overlap: Settings['segmentation']['overlap']
  /** The image's outlines: pieces under them are left alone. */
  objects: readonly Point[][]
}

/** The planes finding reads: the model's first input, and the channel to compare with (null for none). */
export type FindChannels = { locate: PixelArray; compare: PixelArray | null }

/** What finding needs of a model: SamModel's prompt segmentation. */
export type PromptOutliner = {
  segment(embedding: Embedding, prompts: Prompts, options: SegmentOptions): Promise<SegmentResult>
}

/**
 * The prompts for a located piece: its box padded by `BOX_PADDING` and kept
 * on the image, and a + point at its deepest pixel.
 */
export function candidatePrompts(candidate: Candidate, size: { width: number; height: number }): Prompts {
  const [x0, y0, x1, y1] = candidate.bounds
  const padX = (x1 - x0) * BOX_PADDING
  const padY = (y1 - y0) * BOX_PADDING
  // Pixel centres, as SAM's own clamp to [0, size - 1] (prompts are in viewer coordinates).
  const clampX = (x: number) => Math.min(Math.max(x, 0.5), size.width - 0.5)
  const clampY = (y: number) => Math.min(Math.max(y, 0.5), size.height - 0.5)
  return {
    points: [{ x: candidate.centre[0], y: candidate.centre[1], positive: true }],
    box: [clampX(x0 - padX), clampY(y0 - padY), clampX(x1 + padX), clampY(y1 + padY)],
  }
}

/**
 * Where a located piece's outline is expected: its own expected shape, and
 * that of the compared channel's piece overlapping it most, if any is the
 * same object (`SAME_OBJECT`).
 */
export function expectedShapes(candidate: Candidate, compared: readonly Candidate[]): CoarseMask[] {
  let match: Candidate | null = null
  let best = SAME_OBJECT
  for (const other of compared) {
    if (other.mask.data.length !== candidate.mask.data.length) continue
    const overlap = intersectionOverUnion(candidate.mask.data, other.mask.data)
    if (overlap >= best) [match, best] = [other, overlap]
  }
  return match ? [candidate.expected, match.expected] : [candidate.expected]
}

/**
 * The click a person would add to `outline`: a + in the deepest part that
 * every expected shape has and the outline misses, or a − in the deepest part
 * that none has and the outline takes in, whichever is deeper; null when
 * neither is `CORRECTION_DEPTH` cells deep. Parts along the image edge count
 * at their full depth, as the outline should reach the edge where they do.
 */
export function correctionClick(
  outline: readonly Point[],
  expected: readonly CoarseMask[],
  size: { width: number; height: number },
): PromptPoint | null {
  const [grid] = expected
  if (!grid) return null
  const covered = outlineCells(outline, grid)
  const missed = new Uint8Array(covered.length)
  const extra = new Uint8Array(covered.length)
  for (let index = 0; index < covered.length; index++) {
    if (!covered[index] && expected.every((shape) => shape.data[index])) missed[index] = 1
    if (covered[index] && !expected.some((shape) => shape.data[index])) extra[index] = 1
  }
  const deepest = (data: Uint8Array) => deepestCell({ data, width: grid.width, height: grid.height }, { edgeInside: true })
  const plus = deepest(missed)
  const minus = deepest(extra)
  const pick = [plus && { ...plus, positive: true }, minus && { ...minus, positive: false }]
    .filter((error) => error !== null && error.depth >= CORRECTION_DEPTH)
    .sort((a, b) => b!.depth - a!.depth)[0]
  if (!pick) return null
  const [x, y] = pick.cell
  return {
    x: Math.min((x + 0.5) * grid.scale, size.width - 0.5),
    y: Math.min((y + 0.5) * grid.scale, size.height - 0.5),
    positive: pick.positive,
  }
}

/**
 * The outline of one located piece, with the prompts it came from: the box
 * and the click, or the click alone, whichever agrees better with `expected`
 * (the box on a tie), then corrected (`correctionClick`) while each click
 * makes it agree better. The box usually holds the outline to the object;
 * where it lets it spill into the background, the click alone is right.
 * Throws when the model finds nothing there either way.
 */
export async function outlineCandidate(
  model: PromptOutliner,
  embedding: Embedding,
  candidate: Candidate,
  expected: readonly CoarseMask[],
  options: Pick<SegmentOptions, 'smoothing' | 'avoid'>,
): Promise<{ result: SegmentResult; prompts: Prompts }> {
  const boxed = candidatePrompts(candidate, embedding.original)
  let best: { result: SegmentResult; prompts: Prompts } | null = null
  let failure: unknown = null
  for (const prompts of [boxed, { points: boxed.points, box: null }]) {
    try {
      const result = await model.segment(embedding, prompts, { ...options, expected })
      if (!best || (result.agreement ?? 0) > (best.result.agreement ?? 0)) best = { result, prompts }
    } catch (error) {
      failure = error
    }
  }
  if (!best) throw failure
  for (let round = 0; round < MAX_CORRECTIONS; round++) {
    const click = correctionClick(best.result.points, expected, embedding.original)
    if (!click) break
    const prompts: Prompts = { points: [...best.prompts.points, click], box: best.prompts.box }
    let result: SegmentResult
    try {
      result = await model.segment(embedding, prompts, { ...options, expected })
    } catch {
      break // e.g. a + click inside another object
    }
    if ((result.agreement ?? 0) <= (best.result.agreement ?? 0)) break
    best = { result, prompts }
  }
  return best
}

/**
 * The image's objects, largest first: one ("largest") or every one ("all")
 * of the pieces `objectCandidates` locates on `channels.locate` (the model's
 * first input) that the model can outline. A piece whose deepest point lies
 * inside an existing or just-found outline is left alone, so nothing is
 * outlined twice. Nothing is saved.
 */
export async function findObjects(
  model: PromptOutliner,
  embedding: Embedding,
  channels: FindChannels,
  options: FindOptions,
): Promise<FoundObject[]> {
  const { width, height } = embedding.original
  const { minArea } = options.find
  const candidates = objectCandidates(channels.locate, width, height, { minArea })
  const compared = channels.compare ? objectCandidates(channels.compare, width, height, { minArea }) : []
  const wanted = options.find.objects === 'largest' ? 1 : MAX_OBJECTS
  const found: FoundObject[] = []
  for (const candidate of candidates) {
    if (found.length >= wanted) break
    const outlines = [...options.objects, ...found.map((object) => object.points)]
    if (outlines.some((ring) => pointInPolygon(candidate.centre, ring))) continue
    let outlined: { result: SegmentResult; prompts: Prompts }
    try {
      outlined = await outlineCandidate(model, embedding, candidate, expectedShapes(candidate, compared), {
        smoothing: options.smoothing,
        avoid: options.overlap === 'clip' ? outlines : [],
      })
    } catch {
      continue // The model found nothing there: the next piece (the next largest, for "largest").
    }
    const { result, prompts } = outlined
    found.push({
      points: result.points,
      prompts,
      score: result.score,
      doubtful: (result.agreement ?? 0) < DOUBTFUL_BELOW,
    })
  }
  return found
}
