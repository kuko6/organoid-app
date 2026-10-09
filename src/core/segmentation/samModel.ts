import { createRequire } from 'node:module'
import type { InferenceSession, Tensor } from 'onnxruntime-node'
import { pointInPolygon } from '../annotations/geometry'
import type { Point } from '../annotations/types'
import type { PixelArray } from '../images/types'
import { maskToOutline } from './maskOutline'
import { loadModelPackage, type ModelManifest } from './modelPackage'
import type { Prompts } from './prompts'
import { prepareSamInput } from './samPreprocess'
import { binaryMask, candidateOrder, chooseMask, decoderPoints, validatePrompts } from './samPrompts'

// onnxruntime-node is a native addon. Vite leaves it external (vite.config.ts)
// and this ESM bundle loads it through require, which resolves its CommonJS
// entry and .node binary the same way in Node and Electron.
const require = createRequire(import.meta.url)
type Ort = typeof import('onnxruntime-node')
let ort: Ort | null = null
const loadOrt = (): Ort => (ort ??= require('onnxruntime-node') as Ort)

type Size = { width: number; height: number }

/** An image as the model encoded it: what every prompt on that image reuses. */
export type Embedding = { features: Tensor; original: Size; input: Size }

export type SegmentOptions = {
  /** Gaussian sigma (image px) for the mask before tracing; 0 follows the mask. */
  smoothing: number
  /** Outlines the result must stay out of (empty to allow overlap). */
  avoid: readonly Point[][]
}

export type SegmentResult = {
  points: Point[]
  score: number
  /** Points the outline doesn't honour (0 when it agrees with every one). */
  ignoredPoints: number
}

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
    const { Tensor } = loadOrt()
    const { width, height } = embedding.original
    const points = decoderPoints(prompts, embedding.original, embedding.input)
    const outputs = await this.decoder.run({
      image_embeddings: embedding.features,
      point_coords: new Tensor('float32', points.coords, [1, points.count, 2]),
      point_labels: new Tensor('float32', points.labels, [1, points.count]),
      mask_input: new Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new Tensor('float32', new Float32Array(1), [1]),
      orig_im_size: new Tensor('float32', Float32Array.from([height, width]), [2]),
    })
    const masks = outputs.masks.data as Float32Array
    const scores = outputs.iou_predictions.data as Float32Array
    const { maskThreshold, multimaskTokens, singleMaskToken } = this.manifest.output
    const candidates = candidateOrder(points.count, scores, { multimask: multimaskTokens, single: singleMaskToken })
    const { token, disagreements } = chooseMask(masks, candidates, {
      threshold: maskThreshold,
      width,
      height,
      points: prompts.points,
    })

    const outline = maskToOutline(binaryMask(masks, token, maskThreshold, width, height), seeds, {
      smoothing: options.smoothing,
      avoid: options.avoid,
    })
    if (!outline) throw new Error('The model found nothing there.')
    return { points: outline, score: scores[token], ignoredPoints: disagreements }
  }
}
