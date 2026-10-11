import path from 'node:path'
import type { AnnotationObject } from '../annotations/types'
import type { LoadedImage } from '../images/types'
import type { ProjectStore } from '../project/projectStore'
import { measuredChannels } from '../settings/channelRules'
import { measuredObjects } from '../settings/classes'
import { measureImage, type ImageMeasurement } from './measure'
import { MeasurementFiles, measurementStamp } from './measurementFiles'

/** Saves must pause this long before an image's working file is refreshed (ms). */
const REFRESH_DELAY = 1500

/**
 * Keeps each image's measurement working file (measurementFiles.ts) up to
 * date: refreshed in the background after its annotations are saved, and
 * measured on demand (export) when missing or out of date.
 */
export class ProjectMeasurements {
  private readonly files = new Map<string, MeasurementFiles>()
  /** In-flight measurements, by image and stamp, so concurrent requests share one. */
  private readonly running = new Map<string, Promise<ImageMeasurement>>()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(
    private readonly projects: ProjectStore,
    private readonly decode: (projectDir: string, imageId: string) => Promise<LoadedImage>,
  ) {}

  /**
   * After a save: measures the image once saves pause. Failures only reach
   * the log; the export measures again and reports them.
   */
  scheduleRefresh(projectDir: string, imageId: string): void {
    const key = `${path.resolve(projectDir)}\n${imageId}`
    clearTimeout(this.timers.get(key))
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key)
        this.projects
          .readAnnotations(projectDir, imageId)
          .then((objects) => this.measure(projectDir, imageId, objects))
          .catch((error: unknown) => console.error(`Measuring ${imageId} failed:`, error))
      }, REFRESH_DELAY),
    )
  }

  /**
   * The measurement of these objects (as read from the image's annotation
   * file, so exactly the stored outlines), in index order: the working
   * file's when it matches, else measured now and stored.
   */
  async measure(projectDir: string, imageId: string, objects: readonly AnnotationObject[]): Promise<ImageMeasurement> {
    const { image, settings } = this.projects.image(projectDir, imageId)
    // Excluded classes are never measured, so the panel, the export and the
    // working file all see the same objects.
    const ordered = measuredObjects(objects, settings.segmentation.classes).sort((a, b) => a.index - b.index)
    const options = { conversion: settings.measurement.conversion, channels: measuredChannels(settings) }
    const stamp = measurementStamp(ordered, options)
    const dir = path.resolve(projectDir)
    const key = `${dir}\n${imageId}\n${stamp}`
    let pending = this.running.get(key)
    if (!pending) {
      const files = this.filesOf(dir)
      pending = (async () => {
        const stored = await files.read(image.name, stamp)
        if (stored) return stored
        const measurement = measureImage(await this.decode(projectDir, imageId), ordered, options)
        await files.write(image.name, stamp, measurement)
        return measurement
      })().finally(() => this.running.delete(key))
      this.running.set(key, pending)
    }
    return pending
  }

  private filesOf(projectDir: string): MeasurementFiles {
    let files = this.files.get(projectDir)
    if (!files) {
      files = new MeasurementFiles(projectDir)
      this.files.set(projectDir, files)
    }
    return files
  }
}
