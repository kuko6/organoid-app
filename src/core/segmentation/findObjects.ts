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
// outline agrees clearly better with them. They fixed the worst outlines (G5
// 0.918 → 0.963, B1 +0.014 to +0.029, C3 +0.022 without DAPI): 0.972 without
// DAPI (0.934 at worst, D4 0.012 worse), 0.974 with it (0.922 at worst, none
// more than 0.005 worse). E5's lobe and notch they don't fix: a click there
// makes the model's outline worse, so it is undone.
//
// With DAPI the box is drawn around both expected shapes rather than padded
// around the piece, so the outline has less background (loose cells, A1's
// bottom) to spill into: 0.976 (0.930 at worst, D5 0.006 worse), A1 0.955 →
// 0.968, G5 → 0.979. Bright field alone keeps the padded box: 0.973 (0.934 at
// worst), the minimum gain for a click adding 0.001 with no image worse by
// more than 0.005.

/**
 * Padding of the box around a located piece, as a share of its size
 * (if-analysis' DEFAULT_SAM_BOX_PADDING). Pieces miss an object's paler rim;
 * on the reference spheroids this much contained every hand outline.
 */
export const BOX_PADDING = 0.125
/**
 * Margin (grid cells, about 31 px on a 1960 px image) of the box drawn around
 * the expected shapes when a compared channel shows the whole object. A fixed
 * margin rather than a share, so a small object's box isn't tighter than its
 * rim. On the reference spheroids with DAPI 4 did best; 2 cut outlines off,
 * 6 let them spill again.
 */
export const BOX_MARGIN = 4
/**
 * How long (grid cells) an outline may run along a side of the box that isn't
 * the image border before the box counts as having cut the object off, and
 * the padded box is used instead.
 */
const BOX_CONTACT = 3
/**
 * How much better (mean IoU with the expected shapes) a correction click must
 * make the outline to be kept. A smaller gain is noise, and the click can
 * still move the whole outline: A1's at the top gained 0.001 and let its
 * bottom spill further.
 */
export const CORRECTION_GAIN = 0.005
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

type Size = { width: number; height: number }
type Box = [number, number, number, number]

/** The + point at a located piece's deepest pixel. */
export function centrePoint(candidate: Candidate): PromptPoint {
  return { x: candidate.centre[0], y: candidate.centre[1], positive: true }
}

/** A located piece's bounds padded by `BOX_PADDING`, kept on the image. */
export function paddedBox(candidate: Candidate, size: Size): Box {
  const [x0, y0, x1, y1] = candidate.bounds
  const padX = (x1 - x0) * BOX_PADDING
  const padY = (y1 - y0) * BOX_PADDING
  return onImage([x0 - padX, y0 - padY, x1 + padX, y1 + padY], size)
}

/**
 * The box around every expected shape (the rim a dark piece misses
 * included), `margin` grid cells wider on each side, kept on the image.
 */
export function expectedBox(expected: readonly CoarseMask[], size: Size, margin: number): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const shape of expected) {
    for (let y = 0; y < shape.height; y++) {
      for (let x = 0; x < shape.width; x++) {
        if (!shape.data[y * shape.width + x]) continue
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
      }
    }
  }
  const scale = expected[0].scale
  return onImage([(left - margin) * scale, (top - margin) * scale, (right + margin) * scale, (bottom + margin) * scale], size)
}

/** Pixel centres, as SAM's own clamp to [0, size - 1] (prompts are in viewer coordinates). */
function onImage([x0, y0, x1, y1]: Box, size: Size): Box {
  const clampX = (x: number) => Math.min(Math.max(x, 0.5), size.width - 0.5)
  const clampY = (y: number) => Math.min(Math.max(y, 0.5), size.height - 0.5)
  return [clampX(x0), clampY(y0), clampX(x1), clampY(y1)]
}

/**
 * How far (image px) the outline runs along a side of `box` that isn't the
 * image border, within `reach` px of it: where the box cut the object off,
 * the model's mask stops at the box and the outline follows its side.
 */
export function boxContact(outline: readonly Point[], box: Box, size: Size, reach: number): number {
  const [x0, y0, x1, y1] = box
  const sides = [
    { vertical: true, at: x0, border: x0 <= 1 },
    { vertical: true, at: x1, border: x1 >= size.width - 1 },
    { vertical: false, at: y0, border: y0 <= 1 },
    { vertical: false, at: y1, border: y1 >= size.height - 1 },
  ].filter((side) => !side.border)
  let run = 0
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index]
    const b = outline[(index + 1) % outline.length]
    for (const side of sides) {
      const axis = side.vertical ? 0 : 1
      if (Math.abs(a[axis] - side.at) <= reach && Math.abs(b[axis] - side.at) <= reach) {
        run += Math.hypot(b[0] - a[0], b[1] - a[1])
        break
      }
    }
  }
  return run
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
 * makes it agree clearly better (`CORRECTION_GAIN`). The box usually holds
 * the outline to the object; where it lets it spill into the background, the
 * click alone is right.
 *
 * `expected` is the piece's own shape, then the compared channel's piece of
 * the same object, if any (`expectedShapes`). With one, the box is drawn
 * around both (`expectedBox`), leaving the model less background to spill
 * into, unless the outline then runs along the box (`boxContact`): the box
 * cut the object off, and the piece's padded box is used instead, as it is
 * without one. A bright-field piece alone misses the paler rim, even grown,
 * and a box drawn from it made 8 of the 40 reference outlines worse.
 * Throws when the model finds nothing there either way.
 */
export async function outlineCandidate(
  model: PromptOutliner,
  embedding: Embedding,
  candidate: Candidate,
  expected: readonly CoarseMask[],
  options: Pick<SegmentOptions, 'smoothing' | 'avoid'>,
): Promise<{ result: SegmentResult; prompts: Prompts }> {
  type Outlined = { result: SegmentResult; prompts: Prompts }
  const size = embedding.original
  const cell = expected[0]?.scale ?? 1
  const point = centrePoint(candidate)
  let failure: unknown = null
  const attempt = async (prompts: Prompts): Promise<Outlined | null> => {
    try {
      return { result: await model.segment(embedding, prompts, { ...options, expected }), prompts }
    } catch (error) {
      failure = error
      return null
    }
  }
  const agreement = (outlined: Outlined) => outlined.result.agreement ?? 0
  const cutOff = (outlined: Outlined) =>
    outlined.prompts.box !== null &&
    boxContact(outlined.result.points, outlined.prompts.box, size, cell) >= BOX_CONTACT * cell

  let boxed: Outlined | null = null
  if (expected.length > 1) boxed = await attempt({ points: [point], box: expectedBox(expected, size, BOX_MARGIN) })
  if (!boxed || cutOff(boxed)) boxed = await attempt({ points: [point], box: paddedBox(candidate, size) })
  const alone = await attempt({ points: [point], box: null })
  let best = boxed && alone ? (agreement(alone) > agreement(boxed) ? alone : boxed) : (boxed ?? alone)
  if (!best) throw failure

  for (let round = 0; round < MAX_CORRECTIONS; round++) {
    const click = correctionClick(best.result.points, expected, size)
    if (!click) break
    const corrected = await attempt({ points: [...best.prompts.points, click], box: best.prompts.box })
    // e.g. a + click inside another object, a gain too small to trust, or the click ran the outline into the box.
    if (!corrected || agreement(corrected) < agreement(best) + CORRECTION_GAIN) break
    if (cutOff(corrected) && !cutOff(best)) break
    best = corrected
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
