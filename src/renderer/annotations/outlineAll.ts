import type { FoundObject } from '../../core/protocol'
import { hasPrompts } from '../../core/segmentation/prompts'
import type { Statuses } from '../workspace/imageGroups'
import type { AnnotationDocument } from './annotationDocument'

// Outline all images: goes through the images one at a time, asks the core to
// find and outline each one's objects (core/segmentation/findObjects.ts) and
// adds them to the image's annotation document, which saves them like any
// other change. People review and correct the first images while later ones
// are still being outlined, so an image is only filled while nobody has
// touched it: no objects, no outline being drawn, no clicks. Pure (the core
// and the documents come in through `OutlineAllIo`), so it is unit-tested.

export type OutlineAllIo = {
  /** The image's annotation document (AnnotationSessions.open). */
  open(imageId: string): Promise<AnnotationDocument>
  /** The image's objects as the core finds them; it has none yet. */
  find(imageId: string): Promise<FoundObject[]>
}

export type OutlineAllImage = { id: string; name: string }

/** The images a run goes through, in the order given: not marked done, and without objects. */
export function outlineTargets(
  images: readonly OutlineAllImage[],
  statuses: Statuses,
  counts: Readonly<Record<string, number>>,
): OutlineAllImage[] {
  return images
    .filter((image) => statuses[image.name] !== 'done' && !((counts[image.name] ?? 0) > 0))
    .map(({ id, name }) => ({ id, name }))
}

export type OutlineAllProgress = {
  running: boolean
  /** True once a run ended before its last image. */
  stopped: boolean
  /** Images this run goes through. */
  total: number
  /** Images gone through so far, whatever came of them. */
  done: number
  /** Names of the images that got outlines. */
  outlined: string[]
  /** Images where nothing was found. */
  empty: string[]
  /** Images with an outline that disagrees with where the object seemed to be: worth a closer look. */
  doubtful: string[]
  /** Images someone outlined while the run waited, left as they were. */
  skipped: string[]
  failed: { name: string; error: string }[]
}

/** One run over a list of images; `run()` once, `stop()` any time. */
export class OutlineAllRun {
  private stopping = false
  private progress: OutlineAllProgress

  constructor(
    private readonly images: readonly OutlineAllImage[],
    private readonly io: OutlineAllIo,
    /** The class the new objects get (the project's first). */
    private readonly className: string,
    private readonly onProgress: (progress: OutlineAllProgress) => void,
  ) {
    this.progress = {
      running: false,
      stopped: false,
      total: images.length,
      done: 0,
      outlined: [],
      empty: [],
      doubtful: [],
      skipped: [],
      failed: [],
    }
  }

  /** Goes through the images; resolves with the outcome once done or stopped. */
  async run(): Promise<OutlineAllProgress> {
    this.update({ running: true })
    for (const image of this.images) {
      if (this.stopping) break
      try {
        await this.outline(image)
      } catch (error) {
        if (this.stopping) break
        this.update({ failed: [...this.progress.failed, { name: image.name, error: errorMessage(error) }] })
      }
      if (this.stopping) break
      this.update({ done: this.progress.done + 1 })
    }
    this.update({ running: false, stopped: this.progress.done < this.progress.total })
    return this.progress
  }

  /** Ends the run: an answer still on its way is dropped. */
  stop(): void {
    this.stopping = true
  }

  private async outline(image: OutlineAllImage): Promise<void> {
    const document = await this.io.open(image.id)
    if (this.stopping) return
    if (!untouched(document)) return this.add('skipped', image.name)
    const found = await this.io.find(image.id)
    if (this.stopping) return
    // Someone may have started on the image meanwhile: their work wins.
    if (!untouched(document)) return this.add('skipped', image.name)
    if (found.length === 0) return this.add('empty', image.name)
    document.addObjects(
      found.map(({ points, prompts, doubtful }) => ({ points, source: 'auto', prompts, doubtful })),
      this.className,
    )
    this.add('outlined', image.name)
    if (found.some((object) => object.doubtful)) this.add('doubtful', image.name)
  }

  private add(list: 'outlined' | 'empty' | 'doubtful' | 'skipped', name: string): void {
    this.update({ [list]: [...this.progress[list], name] })
  }

  private update(change: Partial<OutlineAllProgress>): void {
    this.progress = { ...this.progress, ...change }
    this.onProgress(this.progress)
  }
}

function untouched(document: AnnotationDocument): boolean {
  const { objects, draft, prompts } = document.getSnapshot()
  return objects.length === 0 && draft === null && !hasPrompts(prompts)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
