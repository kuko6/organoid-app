import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AnnotationFiles } from '../annotations/annotationFiles'
import { rasterise } from '../annotations/raster'
import type { Point } from '../annotations/types'
import { groupFiles } from '../grouping/groupFiles'
import { scanFolder } from '../grouping/scanFolder'
import { loadImage } from '../images/loadImage'
import { readProject } from '../project/projectFile'
import {
  BOX_MARGIN,
  boxContact,
  centrePoint,
  correctionClick,
  CORRECTION_DEPTH,
  CORRECTION_GAIN,
  DOUBTFUL_BELOW,
  expectedBox,
  expectedShapes,
  findObjects,
  outlineCandidate,
  paddedBox,
  type FindOptions,
  type PromptOutliner,
} from './findObjects'
import { intersectionOverUnion, objectCandidates, outlineAgreement, type Candidate, type CoarseMask } from './objectCandidates'
import type { Prompts } from './prompts'
import { SamModel, type Embedding, type SegmentOptions, type SegmentResult } from './samModel'

const WIDTH = 400
const HEIGHT = 300

/** A 16-bit bright-field-like plane: dark discs on a flat bright background. */
function plane(discs: { x: number; y: number; radius: number }[]): Uint16Array {
  const data = new Uint16Array(WIDTH * HEIGHT).fill(50000)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (discs.some((disc) => (x + 0.5 - disc.x) ** 2 + (y + 0.5 - disc.y) ** 2 <= disc.radius ** 2)) {
        data[y * WIDTH + x] = 15000
      }
    }
  }
  return data
}

const embedding: Embedding = {
  features: undefined as unknown as Embedding['features'],
  original: { width: WIDTH, height: HEIGHT },
  input: { width: 1024, height: 768 },
}

/** A model that outlines a 20 px square around the + point, or answers as told. */
function stubModel(answer: (call: number, prompts: Prompts) => Partial<SegmentResult> | Error = () => ({})) {
  const calls: { prompts: Prompts; options: SegmentOptions }[] = []
  const model: PromptOutliner = {
    async segment(_embedding, prompts, options) {
      calls.push({ prompts, options })
      const result = answer(calls.length - 1, prompts)
      if (result instanceof Error) throw result
      const [{ x, y }] = prompts.points
      const square: Point[] = [
        [x - 10, y - 10],
        [x + 10, y - 10],
        [x + 10, y + 10],
        [x - 10, y + 10],
      ]
      return { points: square, score: 0.9, unmetPoints: { positive: 0, negative: 0 }, agreement: 0.9, ...result }
    },
  }
  return { model, calls }
}

const options = (overrides: Partial<FindOptions> = {}): FindOptions => ({
  find: { inputs: { image: 'BF' }, objects: 'all', minArea: 500, compare: null },
  smoothing: 1,
  overlap: 'clip',
  objects: [],
  ...overrides,
})
const largest = { inputs: { image: 'BF' }, objects: 'largest', minArea: 500, compare: null } as const

const big = { x: 120, y: 150, radius: 60 }
const small = { x: 320, y: 150, radius: 30 }

/** The planes finding reads: dark discs to locate, and nothing to compare with. */
const located = (discs: { x: number; y: number; radius: number }[]) => ({ locate: plane(discs), compare: null })

/** A stain-like plane: bright discs on a dark background. */
function stain(discs: { x: number; y: number; radius: number }[]): Uint16Array {
  const dark = plane(discs)
  return dark.map((value) => (value < 30000 ? 40000 : 1000))
}

describe('findObjects', () => {
  it('prompts with the padded box around each piece and a + point deep inside it, then the point alone', async () => {
    const { model, calls } = stubModel()
    await findObjects(model, embedding, located([big]), options())
    const { prompts, options: sent } = calls[0]
    const [x0, y0, x1, y1] = prompts.box!
    // The piece spans about 60..180 × 90..210; the box adds 12.5% of that on each side.
    expect(x0).toBeCloseTo(60 - 15, -1)
    expect(x1).toBeCloseTo(180 + 15, -1)
    expect(y0).toBeCloseTo(90 - 15, -1)
    expect(y1).toBeCloseTo(210 + 15, -1)
    expect(Math.hypot(prompts.points[0].x - big.x, prompts.points[0].y - big.y)).toBeLessThan(5)
    expect(prompts.points[0].positive).toBe(true)
    expect(sent.expected).toHaveLength(1)
    expect(calls[1].prompts).toEqual({ points: prompts.points, box: null })
  })

  it('keeps the box on the image for a piece cut by its edge', () => {
    const [candidate] = objectCandidates(plane([{ x: 10, y: 150, radius: 70 }]), WIDTH, HEIGHT, { minArea: 500 })
    expect(paddedBox(candidate, { width: WIDTH, height: HEIGHT })[0]).toBe(0.5)
  })

  it('with a compared channel, draws the box around both expected shapes instead', async () => {
    const channels = { locate: plane([big]), compare: stain([big]) }
    const { model, calls } = stubModel()
    await findObjects(model, embedding, channels, options())
    const [candidate] = objectCandidates(channels.locate, WIDTH, HEIGHT, { minArea: 500 })
    const shapes = expectedShapes(candidate, objectCandidates(channels.compare, WIDTH, HEIGHT, { minArea: 500 }))
    const size = { width: WIDTH, height: HEIGHT }
    expect(calls[0].prompts.box).toEqual(expectedBox(shapes, size, BOX_MARGIN))
    expect(calls[0].prompts.box![0]).toBeGreaterThan(paddedBox(candidate, size)[0])
    expect(calls[1].prompts.box).toBeNull()
  })

  it('uses the padded box instead when the outline runs along the box drawn around the expected shapes', async () => {
    // The first answer fills its box's right half: its right side runs along the box.
    const { model, calls } = stubModel((call, prompts) => {
      if (call !== 0) return {}
      const [x0, y0, x1, y1] = prompts.box!
      const middle = (x0 + x1) / 2
      return { points: [[middle, y0 + 10], [x1, y0 + 10], [x1, y1 - 10], [middle, y1 - 10]] }
    })
    const channels = { locate: plane([big]), compare: stain([big]) }
    const [found] = await findObjects(model, embedding, channels, options())
    const [candidate] = objectCandidates(channels.locate, WIDTH, HEIGHT, { minArea: 500 })
    const padded = paddedBox(candidate, { width: WIDTH, height: HEIGHT })
    expect(calls[1].prompts.box).toEqual(padded)
    expect(found.prompts.box).toEqual(padded)
  })

  it('keeps the largest object, or every one with later outlines kept out of earlier ones', async () => {
    const one = stubModel()
    const found = await findObjects(one.model, embedding, located([small, big]), options({ find: largest }))
    expect(found).toHaveLength(1)
    expect(one.calls[0].prompts.points[0].x).toBeLessThan(200)

    const every = stubModel()
    const both = await findObjects(every.model, embedding, located([small, big]), options())
    expect(both).toHaveLength(2)
    const second = every.calls.find((call) => call.prompts.points[0].x > 250)!
    expect(second.options.avoid).toEqual([both[0].points])

    const allowed = stubModel()
    await findObjects(allowed.model, embedding, located([small, big]), options({ overlap: 'allow' }))
    expect(allowed.calls.every((call) => call.options.avoid.length === 0)).toBe(true)
  })

  it('leaves pieces under existing outlines alone', async () => {
    const { model, calls } = stubModel()
    const around: Point[] = [
      [40, 70],
      [200, 70],
      [200, 230],
      [40, 230],
    ]
    const found = await findObjects(model, embedding, located([small, big]), options({ objects: [around] }))
    expect(found).toHaveLength(1)
    expect(calls[0].prompts.points[0].x).toBeGreaterThan(250)
    expect(calls[0].options.avoid).toEqual([around])
  })

  it('tries the next piece when the model finds nothing in one either way', async () => {
    const nothing = new Error('The model found nothing there.')
    const { model } = stubModel((call) => (call < 2 ? nothing : {}))
    const found = await findObjects(model, embedding, located([small, big]), options({ find: largest }))
    expect(found).toHaveLength(1)
    expect(found[0].prompts.points[0].x).toBeGreaterThan(250)

    // The point alone still outlines a piece the box found nothing in.
    const boxless = stubModel((call) => (call === 0 ? nothing : {}))
    const [kept] = await findObjects(boxless.model, embedding, located([big]), options())
    expect(kept.prompts.box).toBeNull()
  })

  it('keeps whichever of the box and the point alone agrees better, the box on a tie', async () => {
    const spilling = stubModel((_call, prompts) => ({ agreement: prompts.box ? 0.8 : 0.93 }))
    const [found] = await findObjects(spilling.model, embedding, located([big]), options())
    expect(found).toMatchObject({ prompts: { box: null }, doubtful: false })

    const tied = stubModel(() => ({ agreement: 0.95 }))
    const [kept] = await findObjects(tied.model, embedding, located([big]), options())
    expect(kept.prompts.box).not.toBeNull()
  })

  it(`marks outlines agreeing under ${DOUBTFUL_BELOW} with where they were expected as doubtful`, async () => {
    const { model } = stubModel((call) => ({ agreement: call < 2 ? 0.95 : 0.85 }))
    const found = await findObjects(model, embedding, located([small, big]), options())
    expect(found.map((object) => object.doubtful)).toEqual([false, true])
  })

  it("compares with the other channel's piece of the same object only", async () => {
    const same = stubModel()
    await findObjects(same.model, embedding, { locate: plane([big]), compare: stain([big]) }, options())
    expect(same.calls[0].options.expected).toHaveLength(2)

    const elsewhere = stubModel()
    await findObjects(elsewhere.model, embedding, { locate: plane([big]), compare: stain([small]) }, options())
    expect(elsewhere.calls[0].options.expected).toHaveLength(1)
  })

  it(`keeps a correction click only when the outline agrees at least ${CORRECTION_GAIN} better`, async () => {
    const slightly = stubModel((_call, prompts) => ({ agreement: 0.9 + prompts.points.length / 1000 }))
    const [kept] = await findObjects(slightly.model, embedding, located([big]), options())
    expect(kept.prompts.points).toHaveLength(1)
  })

  it('adds correction clicks while each makes the outline agree better, up to three', async () => {
    // The stub outlines a 20 px square around the first point: far smaller
    // than the 120 px disc located, so a + click is due each time.
    const improving = stubModel((_call, prompts) => ({ agreement: 0.9 + prompts.points.length / 100 }))
    const [corrected] = await findObjects(improving.model, embedding, located([big]), options())
    expect(corrected.prompts.points).toHaveLength(4)
    expect(corrected.prompts.points.slice(1).every((point) => point.positive)).toBe(true)

    const steady = stubModel()
    const [kept] = await findObjects(steady.model, embedding, located([big]), options())
    expect(kept.prompts.points).toHaveLength(1)
    expect(steady.calls).toHaveLength(3) // box, point alone, one correction tried
  })

  it('finds nothing in a flat image', async () => {
    const { model, calls } = stubModel()
    expect(await findObjects(model, embedding, located([]), options())).toEqual([])
    expect(calls).toEqual([])
  })
})

describe('correctionClick', () => {
  // A 64 × 64 grid of 4 px cells (a 256 px image), the expected shape its middle 40 × 40 cells.
  const grid = (inside: (x: number, y: number) => boolean): CoarseMask => ({
    data: Uint8Array.from({ length: 64 * 64 }, (_, index) => (inside(index % 64, Math.floor(index / 64)) ? 1 : 0)),
    width: 64,
    height: 64,
    scale: 4,
  })
  const shape = grid((x, y) => x >= 12 && x < 52 && y >= 12 && y < 52)
  const size = { width: 256, height: 256 }
  const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
    [x0 * 4, y0 * 4],
    [x1 * 4, y0 * 4],
    [x1 * 4, y1 * 4],
    [x0 * 4, y1 * 4],
  ]

  it('clicks + in the deepest part the outline misses, and − in the deepest part it takes in', () => {
    // Missing the right 16 columns: a + in the middle of them.
    const plus = correctionClick(rect(12, 12, 36, 52), [shape], size)!
    expect(plus.positive).toBe(true)
    expect(plus.x / 4).toBeGreaterThan(40)
    expect(plus.x / 4).toBeLessThan(48)
    // Reaching 16 columns past the right side: a − there.
    const minus = correctionClick(rect(12, 12, 64, 52), [shape], size)!
    expect(minus.positive).toBe(false)
    expect(minus.x / 4).toBeGreaterThan(52)
  })

  it(`leaves differences under ${CORRECTION_DEPTH} cells deep alone`, () => {
    expect(correctionClick(rect(12, 12, 52, 52), [shape], size)).toBeNull()
    expect(correctionClick(rect(12, 12, 46, 52), [shape], size)).toBeNull()
  })

  it('clicks only where every expected shape agrees', () => {
    const narrower = grid((x, y) => x >= 12 && x < 36 && y >= 12 && y < 52)
    expect(correctionClick(rect(12, 12, 36, 52), [shape, narrower], size)).toBeNull()
  })

  it(`draws the box around every expected shape, ${BOX_MARGIN} cells wider and kept on the image`, () => {
    const other = grid((x, y) => x >= 20 && x < 56 && y >= 8 && y < 40)
    // Cells 12..56 × 8..52, then 4 cells (16 px) on each side.
    expect(expectedBox([shape, other], size, 4)).toEqual([32, 16, 240, 224])
    const atEdge = grid((x, y) => x < 20 && y >= 12 && y < 52)
    expect(expectedBox([atEdge], size, 4)[0]).toBe(0.5)
  })

  it("measures how far an outline runs along the box's sides, but not along the image border", () => {
    const box: [number, number, number, number] = [40, 40, 200, 200]
    // Along the right side for 100 px (and 2 px off it), clear of the others.
    const along: Point[] = [
      [100, 60],
      [198, 60],
      [198, 160],
      [100, 160],
    ]
    expect(boxContact(along, box, size, 4)).toBe(100)
    expect(boxContact(along, box, size, 1)).toBe(0)
    // The same where that side is the image border.
    const atBorder = along.map(([x, y]): Point => [x === 198 ? 253.5 : x, y])
    expect(boxContact(atBorder, [40, 40, 255.5, 200], size, 4)).toBe(0)
  })
})

// --- evaluation on a real project ---------------------------------------------------
//
// Scores Outline all images against a project's own outlines, image by image:
//
//   ORGANOID_EVAL_PROJECT=<project folder> npx vitest run src/core/segmentation/findObjects.test.ts
//
// The model is models/<settings.segmentation.model> in this repo, looking at
// Outline all images' channels (settings.segmentation.find.inputs). The channel
// to compare with is the project's (settings.segmentation.find.compare), or
// ORGANOID_EVAL_COMPARE (a channel name, or "none"). Besides what Outline all
// images does it tries the prompts it is made of, so one run says which to keep. Two
// people outlining the 40 reference spheroids (#26B0551282) agreed at IoU 0.976
// on average, 0.952 at worst: as close as an automatic outline can be expected
// to get.

const evalProject = process.env.ORGANOID_EVAL_PROJECT
const MODELS_DIR = fileURLToPath(new URL('../../../models/', import.meta.url))

/**
 * What Outline all images does (outlineCandidate), then the prompts it is
 * made of, one at a time: the + point with the box drawn around the expected
 * shapes, with the piece's padded box (also as SAM itself would choose,
 * without expected shapes), and alone.
 */
type Variant = 'outline all' | 'expected box' | 'padded box' | 'SAM choice' | 'point'
const VARIANTS: Variant[] = ['outline all', 'expected box', 'padded box', 'SAM choice', 'point']
/** IoU and area ratio against the hand outline, agreement with the located piece, and whether the box was dropped. */
type Score = { iou: number; area: number; agreement: number; clickOnly: boolean }
const MISSED: Score = { iou: 0, area: 0, agreement: 0, clickOnly: false }

describe.runIf(evalProject)('Outline all images on a real project (ORGANOID_EVAL_PROJECT)', () => {
  it("scores the found outlines against the project's", { timeout: 3_600_000 }, async () => {
    const projectDir = path.resolve(evalProject!)
    const { file, dataRoot } = await readProject(projectDir)
    if (!dataRoot) throw new Error("The project's data folder can't be found.")
    const { settings } = file
    const { smoothing, find, classes } = settings.segmentation
    const { inputs } = find
    const override = process.env.ORGANOID_EVAL_COMPARE
    const compareLabel = override === undefined ? find.compare : override === 'none' ? null : override
    const model = await SamModel.load(path.join(MODELS_DIR, settings.segmentation.model))
    const grouping = groupFiles(await scanFolder(dataRoot, { skip: [projectDir] }), settings)
    const annotations = new AnnotationFiles(projectDir)
    const seen = new Set([...Object.values(inputs), ...(compareLabel ? [compareLabel] : [])])

    const rows: string[] = []
    const located: number[] = []
    const comparedPieces: number[] = []
    const scores = Object.fromEntries(VARIANTS.map((variant) => [variant, [] as Score[]])) as Record<Variant, Score[]>
    let images = 0
    let seconds = 0
    for (const image of grouping.images) {
      const truth = (await annotations.read(image.name, classes[0])).map((object) => object.points)
      if (truth.length === 0) continue
      images += 1
      const started = performance.now()
      const files = image.files.filter((each) => each.channel === null || seen.has(each.channel))
      const loaded = await loadImage(dataRoot, { ...image, files }, settings.channels)
      const { width, height } = loaded
      const planes = model.slots.map((slot) => {
        const channel = loaded.channels.find((candidate) => candidate.label === inputs[slot])
        if (!channel) throw new Error(`${image.name} has no ${inputs[slot]} channel`)
        return channel.data
      })
      const embedding = await model.embed(planes, { width, height })
      const candidates = objectCandidates(planes[0], width, height, { minArea: find.minArea })
      const comparePlane = loaded.channels.find((channel) => channel.label === compareLabel)?.data
      const compared = comparePlane ? objectCandidates(comparePlane, width, height, { minArea: find.minArea }) : []

      // Each hand outline against the located piece covering it best, and the outlines made from that piece.
      for (const ring of truth) {
        const expected = rasterise([ring], width, height)
        const match = bestMatch(candidates, ring)
        located.push(match?.iou ?? 0)
        comparedPieces.push(bestMatch(compared, ring)?.iou ?? 0)
        const shapes = match ? expectedShapes(match.candidate, compared) : []
        const cells: string[] = []
        for (const variant of VARIANTS) {
          const score = match ? await outlineScore(model, embedding, match.candidate, shapes, variant, expected, smoothing) : MISSED
          scores[variant].push(score)
          cells.push(`${score.iou.toFixed(3)} ×${score.area.toFixed(2)}`)
        }
        const chosen = scores['outline all'].at(-1)!
        const note = `${chosen.agreement.toFixed(2)}${chosen.clickOnly ? ' click' : ''}${shapes.length > 1 ? ' +' : ''}`
        rows.push(
          [
            image.name.padEnd(12),
            String(candidates.length).padStart(6),
            (match?.iou ?? 0).toFixed(3).padStart(8),
            ...cells.map((cell) => cell.padStart(14)),
            note.padStart(10),
          ].join('  '),
        )
      }
      const took = (performance.now() - started) / 1000
      seconds += took
      rows[rows.length - 1] += `  ${took.toFixed(1)} s`
    }

    const header = [
      'image'.padEnd(12),
      'pieces',
      'located',
      ...VARIANTS.map((variant) => variant.padStart(14)),
      'agreement'.padStart(10),
    ].join('  ')
    const summary = [
      `located     ${describeValues(located)}`,
      ...(compareLabel ? [`${compareLabel.padEnd(11)} ${describeValues(comparedPieces)}  (its located pieces)`] : []),
      ...VARIANTS.map((variant) => {
        const values = scores[variant]
        const areas = values.map((score) => score.area)
        const mean = areas.reduce((sum, area) => sum + area, 0) / areas.length
        const sd = Math.sqrt(areas.reduce((sum, area) => sum + (area - mean) ** 2, 0) / areas.length)
        return `${variant.padEnd(11)} ${describeValues(values.map((score) => score.iou))}  area ×${mean.toFixed(3)} ± ${sd.toFixed(3)}`
      }),
      `two people on the reference spheroids: mean 0.976  min 0.952  area ×1.006 ± 0.015`,
      `agreement: Outline all's outline against where it was expected; "click": the point alone won; "+": ${compareLabel ?? 'a second channel'} too. Under ${DOUBTFUL_BELOW} is marked "!".`,
      `compared with: ${compareLabel ?? 'nothing'}`,
      `${images} images in ${seconds.toFixed(0)} s; pieces = located pieces of at least ${find.minArea} px (what "Every object" would outline)`,
    ]
    console.log(['', header, ...rows, '', ...summary, ''].join('\n'))
    expect(images).toBeGreaterThan(0)
  })
})

function bestMatch(candidates: readonly Candidate[], ring: readonly Point[]): { candidate: Candidate; iou: number } | null {
  let best: { candidate: Candidate; iou: number } | null = null
  for (const candidate of candidates) {
    const iou = outlineAgreement(ring, candidate.mask)
    if (!best || iou > best.iou) best = { candidate, iou }
  }
  return best && best.iou > 0 ? best : null
}

async function outlineScore(
  model: SamModel,
  embedding: Embedding,
  candidate: Candidate,
  shapes: readonly CoarseMask[],
  variant: Variant,
  expected: Uint8Array,
  smoothing: number,
): Promise<Score> {
  const points = [centrePoint(candidate)]
  try {
    let result: SegmentResult
    let clickOnly = false
    if (variant === 'outline all') {
      const outlined = await outlineCandidate(model, embedding, candidate, shapes, { smoothing, avoid: [] })
      result = outlined.result
      clickOnly = outlined.prompts.box === null
    } else {
      const box =
        variant === 'point'
          ? null
          : variant === 'expected box'
            ? expectedBox(shapes, embedding.original, BOX_MARGIN)
            : paddedBox(candidate, embedding.original)
      const varied: Prompts = { points, box }
      result = await model.segment(embedding, varied, {
        smoothing,
        avoid: [],
        expected: variant === 'SAM choice' ? undefined : shapes,
      })
    }
    const { width, height } = embedding.original
    const outline = rasterise([result.points], width, height)
    return {
      iou: intersectionOverUnion(outline, expected),
      area: count(outline) / count(expected),
      agreement: result.agreement ?? 0,
      clickOnly,
    }
  } catch {
    return MISSED
  }
}

function count(mask: Uint8Array): number {
  let total = 0
  for (let index = 0; index < mask.length; index++) total += mask[index]
  return total
}

function describeValues(values: readonly number[]): string {
  const sorted = [...values].sort((a, b) => a - b)
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length
  const median = sorted[Math.floor(sorted.length / 2)]
  const below = sorted.filter((value) => value < 0.9).length
  return `mean ${mean.toFixed(3)}  median ${median.toFixed(3)}  min ${sorted[0].toFixed(3)}  under 0.90: ${below}/${sorted.length}`
}
