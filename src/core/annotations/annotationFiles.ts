import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { writeFileAtomic } from '../io/writeFileAtomic'
import { SerialTasks } from '../util/serialTasks'
import { annotationFileName } from './fileNames'
import { fromFeatureCollection, toFeatureCollection } from './geojson'
import type { AnnotationObject } from './types'

export const ANNOTATIONS_FOLDER = 'annotations'

/** Per image name: committed objects, and the images with an outline to check (AnnotationObject.doubtful). */
export type AnnotationTally = { counts: Record<string, number>; doubtful: string[] }

/**
 * One project's `annotations/` folder: one GeoJSON per image, written
 * atomically. Writes to the same file run one after another so an older
 * state never lands last.
 */
export class AnnotationFiles {
  private readonly folder: string
  private readonly writes = new SerialTasks()

  constructor(projectDir: string) {
    this.folder = path.join(projectDir, ANNOTATIONS_FOLDER)
  }

  /** The image's objects; an image without a file has none. */
  async read(imageName: string, defaultClass: string): Promise<AnnotationObject[]> {
    const file = this.path(imageName)
    await this.writes.settled(file)
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    try {
      return fromFeatureCollection(JSON.parse(text), defaultClass)
    } catch (error) {
      throw new Error(`${path.basename(file)} can't be read: ${error instanceof Error ? error.message : error}`)
    }
  }

  async write(imageName: string, objects: readonly AnnotationObject[]): Promise<void> {
    const file = this.path(imageName)
    // Compact: indentation puts every coordinate on its own lines and more
    // than doubles the file. Any JSON viewer pretty-prints it when needed.
    const text = `${JSON.stringify(toFeatureCollection(imageName, objects))}\n`
    await this.writes.run(file, () => writeFileAtomic(file, text))
  }

  /**
   * What the image list shows of each image with a readable file: its object
   * count, and whether it has an outline Outline all images wasn't sure of.
   * Unreadable files are left out here; opening that image reports them.
   */
  async tally(imageNames: readonly string[], defaultClass: string): Promise<AnnotationTally> {
    let present: Set<string>
    try {
      present = new Set(await readdir(this.folder))
    } catch {
      return { counts: {}, doubtful: [] }
    }
    const counts: Record<string, number> = {}
    const doubtful = new Set<string>()
    await Promise.all(
      imageNames
        .filter((name) => present.has(annotationFileName(name)))
        .map(async (name) => {
          try {
            const objects = await this.read(name, defaultClass)
            counts[name] = objects.length
            if (objects.some((object) => object.doubtful)) doubtful.add(name)
          } catch {
            // Reported when the image is opened.
          }
        }),
    )
    // In the order asked, not the order the reads finished.
    return { counts, doubtful: imageNames.filter((name) => doubtful.has(name)) }
  }

  private path(imageName: string): string {
    return path.join(this.folder, annotationFileName(imageName))
  }
}
