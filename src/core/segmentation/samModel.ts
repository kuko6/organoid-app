import { createRequire } from 'node:module'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { pointInPolygon } from '../annotations/geometry'
import type { Point } from '../annotations/types'
import type { PixelArray } from '../images/types'
import { maskToOutline } from './maskOutline'
import { loadModelPackage, type ModelManifest } from './modelPackage'
import { expectedAgreement, type CoarseMask } from './objectCandidates'
import type { Prompts } from './prompts'
import { prepareSamInput } from './samPreprocess'
import {
  binaryMask,
  candidateOrder,
  chooseMask,
  decoderPoints,
  LOW_RES_SIDE,
  maskCell,
  overlapOrder,
  unmetPoints,
  validatePrompts,
  type UnmetPoints,
} from './samPrompts'

// onnxruntime-node is a native addon. Vite leaves it external (vite.config.ts)
// and this ESM bundle loads it through require, which resolves its CommonJS
// entry and .node binary the same way in Node and Electron.
const require = createRequire(import.meta.url)
type Ort = typeof import('onnxruntime-node')
let ort: Ort | null = null
const loadOrt = (): Ort => (ort ??= require('onnxruntime-node') as Ort)

type Size = { width: number; height: number }

/**
 * Extra decoder runs when the chosen mask ignores a click. SAM is trained to
 * correct a mask it is handed back with the same points; on recorded clicks
 * one such pass honoured nearly every click the first answer ignored.
 */
const REFINEMENT_PASSES = 2

/** An image as the model encoded it: what every prompt on that image reuses. */
export type Embedding = { features: Tensor; original: Size; input: Size }

export type SegmentOptions = {
  /**
   * How far the mask is smoothed before tracing, in pixels of the model's
   * mask (`maskCell`), so one strength suits every image size; 0 follows the
   * mask.
   */
  smoothing: number
  /** Outlines the result must stay out of (empty to allow overlap). */
  avoid: readonly Point[][]
  /**
   * Where the object's outline is expected (objectCandidates.ts `expected`,
   * from one channel or more), for prompts made without clicks: of the masks
   * agreeing with the points, the one agreeing best with these on average is
   * taken instead of the one SAM ranks first.
   */
  expected?: readonly CoarseMask[]
}

export type SegmentResult = {
  points: Point[]
  score: number
  /** Clicks the outline doesn't honour (none when it agrees with every one). */
  unmetPoints: UnmetPoints
  /** The outline's mean IoU with the `expected` shapes on their grid; null without any. */
  agreement: number | null
}

type DecoderPoints = ReturnType<typeof decoderPoints>
type Decoded = { masks: Float32Array; scores: Float32Array; lowRes: Float32Array | null }

/** One loaded SAM-family package: an image encoder and a prompt decoder. */
export class SamModel {
  private constructor(
    readonly manifest: ModelManifest,
    private readonly encoder: InferenceSession,
    private readonly decoder: InferenceSession,
  ) {}

  static async load(directory: string): Promise<SamModel> {
    const { manifest, encoder, decoder } = await loadModelPackage(directory)
    const { InferenceSession } = loadOrt()
    const options: InferenceSession.SessionOptions = {
      executionProviders: ['cpu'],
      // Interactive requests shouldn't keep a large allocator arena alive
      // between images (the WSI viewer's sidecar does the same).
      enableCpuMemArena: false,
    }
    return new SamModel(
      manifest,
      await InferenceSession.create(encoder, options),
      await InferenceSession.create(decoder, options),
    )
  }

  /** Named inputs the project maps channels to (e.g. ["image"]). */
  get slots(): string[] {
    return this.manifest.input.slots
  }

  /** Runs the image encoder: the slow step (about a second on CPU). */
  async embed(planes: readonly PixelArray[], original: Size): Promise<Embedding> {
    const { input } = this.manifest
    const { tensor, inputSize } = prepareSamInput(planes, original.width, original.height, {
      percentiles: [input.normalization.low, input.normalization.high],
      longestSide: input.longestSide,
      pixelMean: input.pixelMean,
      pixelStd: input.pixelStd,
    })
    const { Tensor } = loadOrt()
    const side = input.longestSide
    const outputs = await this.encoder.run({ image: new Tensor('float32', tensor, [1, 3, side, side]) })
    return { features: outputs.image_embeddings, original, input: inputSize }
  }

  /** Runs the prompt decoder and turns the chosen mask into an outline. */
  async segment(embedding: Embedding, prompts: Prompts, options: SegmentOptions): Promise<SegmentResult> {
    validatePrompts(prompts, embedding.original)
    const seeds = prompts.points.filter((point) => point.positive).map((point): Point => [point.x, point.y])
    // The outline can't include a + point that another object owns.
    if (options.avoid.some((ring) => seeds.some((seed) => pointInPolygon(seed, ring)))) {
      throw new Error('A + point is inside an existing object. Move it, or delete that object first.')
    }
    const { width, height } = embedding.original
    const points = decoderPoints(prompts, embedding.original, embedding.input)
    const { maskThreshold, multimaskTokens, singleMaskToken } = this.manifest.output
    const expected = options.expected?.length ? options.expected : null
    const tokens = [...new Set([singleMaskToken, ...multimaskTokens])]
    const order = ({ masks, scores }: Decoded) =>
      expected
        ? overlapOrder(masks, tokens, { threshold: maskThreshold, width, height, references: expected })
        : candidateOrder(points.count, scores, { multimask: multimaskTokens, single: singleMaskToken })
    const choose = (decoded: Decoded) =>
      chooseMask(decoded.masks, order(decoded), { threshold: maskThreshold, width, height, points: prompts.points })

    let decoded = await this.decode(embedding, points, null)
    let chosen = choose(decoded)
    for (let pass = 0; pass < REFINEMENT_PASSES && chosen.disagreements > 0 && decoded.lowRes; pass++) {
      const plane = LOW_RES_SIDE * LOW_RES_SIDE
      const refined = await this.decode(embedding, points, decoded.lowRes.slice(chosen.token * plane, (chosen.token + 1) * plane))
      const rechosen = choose(refined)
      if (rechosen.disagreements >= chosen.disagreements) break
      decoded = refined
      chosen = rechosen
    }
    const { masks, scores } = decoded
    const { token } = chosen

    const outline = maskToOutline(binaryMask(masks, token, maskThreshold, width, height), seeds, {
      smoothing: options.smoothing * maskCell(embedding.original),
      avoid: options.avoid,
    })
    if (!outline) throw new Error('The model found nothing there.')
    return {
      points: outline,
      score: scores[token],
      unmetPoints: unmetPoints(prompts.points, outline),
      agreement: expected ? expectedAgreement(outline, expected) : null,
    }
  }

  /** One decoder run; `maskInput` is a low-resolution mask from an earlier run to correct, or null. */
  private async decode(embedding: Embedding, points: DecoderPoints, maskInput: Float32Array | null): Promise<Decoded> {
    const { Tensor } = loadOrt()
    const { width, height } = embedding.original
    const outputs = await this.decoder.run({
      image_embeddings: embedding.features,
      point_coords: new Tensor('float32', points.coords, [1, points.count, 2]),
      point_labels: new Tensor('float32', points.labels, [1, points.count]),
      mask_input: new Tensor('float32', maskInput ?? new Float32Array(LOW_RES_SIDE * LOW_RES_SIDE), [
        1,
        1,
        LOW_RES_SIDE,
        LOW_RES_SIDE,
      ]),
      has_mask_input: new Tensor('float32', Float32Array.from([maskInput ? 1 : 0]), [1]),
      orig_im_size: new Tensor('float32', Float32Array.from([height, width]), [2]),
    })
    // Packages exported before the refinement pass was used may lack this output.
    const lowRes = outputs.low_res_masks?.data
    return {
      masks: outputs.masks.data as Float32Array,
      scores: outputs.iou_predictions.data as Float32Array,
      lowRes: lowRes instanceof Float32Array ? lowRes : null,
    }
  }
}
