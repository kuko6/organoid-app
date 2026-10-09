import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { writeFileAtomic } from '../project/writeFileAtomic'
import { fromFeatureCollection, toFeatureCollection } from './geojson'
import type { AnnotationObject } from './types'

export const ANNOTATIONS_FOLDER = 'annotations'
const EXTENSION = '.geojson'

/**
 * An image's name as a file name stem. Image names come from the settings'
 * name template, so characters no file system accepts are replaced.
 */
export function imageFileStem(imageName: string): string {
  return imageName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
}

/** File name for an image's annotations. */
export function annotationFileName(imageName: string): string {
  return `${imageFileStem(imageName)}${EXTENSION}`
}

/**
 * One project's `annotations/` folder: one GeoJSON per image, written
 * atomically. Writes to the same file run one after another so an older
 * state never lands last.
 */
export class AnnotationFiles {
  private readonly folder: string
  private readonly writes = new Map<string, Promise<void>>()

  constructor(projectDir: string) {
    this.folder = path.join(projectDir, ANNOTATIONS_FOLDER)
  }

  /** The image's objects; an image without a file has none. */
  async read(imageName: string, defaultClass: string): Promise<AnnotationObject[]> {
    const file = this.path(imageName)
    await this.writes.get(file)?.catch(() => {})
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
    const write = (this.writes.get(file) ?? Promise.resolve())
      .catch(() => {}) // A failed write is reported to its caller; later writes still run.
      .then(() => writeFileAtomic(file, text))
    this.writes.set(file, write)
    await write
  }

  /**
   * Object count per image name, for every image with a readable file.
   * Unreadable files are left out here; opening that image reports them.
   */
  async counts(imageNames: readonly string[], defaultClass: string): Promise<Record<string, number>> {
    let present: Set<string>
    try {
      present = new Set(await readdir(this.folder))
    } catch {
      return {}
    }
    const counts: Record<string, number> = {}
    await Promise.all(
      imageNames
        .filter((name) => present.has(annotationFileName(name)))
        .map(async (name) => {
          try {
            counts[name] = (await this.read(name, defaultClass)).length
          } catch {
            // Reported when the image is opened.
          }
        }),
    )
    return counts
  }

  private path(imageName: string): string {
    return path.join(this.folder, annotationFileName(imageName))
  }
}
