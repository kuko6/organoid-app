import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { imageFileStem } from '../annotations/fileNames'
import type { AnnotationObject } from '../annotations/types'
import { writeFileAtomic } from '../io/writeFileAtomic'
import type { Conversion } from './conversion'
import type { ImageMeasurement } from './measure'

// The project's measurements/ folder: one working file per image with what
// measureImage found, stamped with what it was measured from (outlines,
// conversion, channels, and the image's files: images/imageSource.ts). A
// file whose stamp no longer matches is out of date and is measured again;
// nothing else ever invalidates one.

export const MEASUREMENTS_FOLDER = 'measurements'
// 2 added each object's own pixel count (its area without a channel).
const FILE_VERSION = 2

const ChannelValuesSchema = z.object({
  pixels: z.number(),
  rawSum: z.number(),
  histogram: z.array(z.tuple([z.number(), z.number()])),
})

const StoredSchema = z.object({
  version: z.literal(FILE_VERSION),
  image: z.string(),
  stamp: z.string(),
  measurement: z.object({
    background: z.record(z.string(), z.number().nullable()),
    objects: z.array(z.object({ id: z.string(), pixels: z.number(), channels: z.record(z.string(), ChannelValuesSchema) })),
  }),
})

/** What a measurement depends on, as one short string. */
export function measurementStamp(
  objects: readonly AnnotationObject[],
  options: { conversion: Conversion; channels: readonly string[]; source: string },
): string {
  const text = JSON.stringify({
    conversion: options.conversion,
    channels: options.channels,
    source: options.source,
    objects: objects.map((object) => [object.id, object.points]),
  })
  return createHash('sha256').update(text).digest('hex').slice(0, 32)
}

export class MeasurementFiles {
  private readonly folder: string
  private readonly writes = new Map<string, Promise<void>>()

  constructor(projectDir: string) {
    this.folder = path.join(projectDir, MEASUREMENTS_FOLDER)
  }

  /** The stored measurement if it was made with `stamp`, else null. */
  async read(imageName: string, stamp: string): Promise<ImageMeasurement | null> {
    const file = this.path(imageName)
    await this.writes.get(file)?.catch(() => {})
    try {
      const stored = StoredSchema.parse(JSON.parse(await readFile(file, 'utf8')))
      return stored.stamp === stamp ? stored.measurement : null
    } catch {
      // Missing, unreadable or from another version: measured again.
      return null
    }
  }

  async write(imageName: string, stamp: string, measurement: ImageMeasurement): Promise<void> {
    const file = this.path(imageName)
    const text = `${JSON.stringify({ version: FILE_VERSION, image: imageName, stamp, measurement })}\n`
    const write = (this.writes.get(file) ?? Promise.resolve()).catch(() => {}).then(() => writeFileAtomic(file, text))
    this.writes.set(file, write)
    await write
  }

  private path(imageName: string): string {
    return path.join(this.folder, `${imageFileStem(imageName)}.json`)
  }
}
