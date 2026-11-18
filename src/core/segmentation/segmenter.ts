import path from 'node:path'
import type { PixelArray } from '../images/types'
import { PromiseCache } from '../util/promiseCache'
import { findObjects, type FindOptions, type FoundObject } from './findObjects'
import type { Prompts } from './prompts'
import { SamModel, type Embedding, type SegmentOptions, type SegmentResult } from './samModel'

/** Encoded images kept: the current one and the next, plus one to spare (~4 MB each). */
const EMBEDDING_CACHE_SIZE = 3

/** The image a request is about, resolved lazily: the planes depend on the model's slots. */
export type SegmentationImage = {
  /** Identifies the image and its channel mapping, for the embedding cache. */
  key: string
  width: number
  height: number
  /** The planes for these model slots, in order. */
  planes: (slots: readonly string[]) => PixelArray[]
}

/**
 * Prompt segmentation for the core process. Models load once per name from
 * `<modelsDir>/<name>/`; image embeddings are cached, so refining prompts on
 * an image only reruns the fast decoder.
 */
export class Segmenter {
  private readonly models = new PromiseCache<SamModel>(2)
  private readonly embeddings = new PromiseCache<Embedding>(EMBEDDING_CACHE_SIZE)

  constructor(private readonly modelsDir: string) {}

  /** Encodes the image ahead of time, so the first prompt answers quickly. */
  async prepare(modelName: string, image: SegmentationImage): Promise<void> {
    const model = await this.model(modelName)
    await this.embedding(model, modelName, image)
  }

  async segment(
    modelName: string,
    image: SegmentationImage,
    prompts: Prompts,
    options: SegmentOptions,
  ): Promise<SegmentResult> {
    const model = await this.model(modelName)
    return model.segment(await this.embedding(model, modelName, image), prompts, options)
  }

  /**
   * Finds and outlines the image's objects without clicks (findObjects.ts),
   * located on the model's first input and compared with `compare` (a plane
   * of another channel, or null). The embedding is not cached: Outline all
   * images goes through every image, which would push out the ones people
   * are clicking on.
   */
  async findObjects(
    modelName: string,
    image: SegmentationImage,
    compare: PixelArray | null,
    options: FindOptions,
  ): Promise<FoundObject[]> {
    const model = await this.model(modelName)
    const planes = image.planes(model.slots)
    const embedding = await model.embed(planes, { width: image.width, height: image.height })
    return findObjects(model, embedding, { locate: planes[0], compare }, options)
  }

  private model(name: string): Promise<SamModel> {
    // The name comes from project settings and becomes a folder name.
    if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) throw new Error(`Invalid model name "${name}"`)
    return this.models.get(name, () => SamModel.load(path.join(this.modelsDir, name)))
  }

  private embedding(model: SamModel, modelName: string, image: SegmentationImage): Promise<Embedding> {
    return this.embeddings.get(`${modelName}\n${image.key}`, () =>
      model.embed(image.planes(model.slots), { width: image.width, height: image.height }),
    )
  }
}
