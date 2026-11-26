import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { annotationFileName } from '../annotations/fileNames'
import { exportProblems, toExportCollection } from '../annotations/export'
import type { AnnotationObject } from '../annotations/types'
import type { ProjectMeasurements } from '../measurement/projectMeasurements'
import { writeCsv, writeWorkbook } from '../measurement/tableFiles'
import { measurementTables, type MeasuredObjects } from '../measurement/tables'
import { columnName } from '../settings/columns'
import type { ProjectStore } from './projectStore'
import { writeFileAtomic } from '../io/writeFileAtomic'

// One export: a new dated folder laid out like if-analysis' output folder,
// annotations/ (one clean GeoJSON per image) beside measurements.csv and
// measurements.xlsx (the measurements table plus the settings' summaries).

export type ProjectExport = {
  /** The folder the export created. */
  folder: string
  /** Annotation files written, one per image. */
  images: number
  objects: number
  /** Exported images not marked done: other tools will take them as finished. */
  notDone: string[]
  /** What if-analysis would refuse, as "<image>: <problem>". */
  problems: string[]
  /** Images left out because their annotations couldn't be read, as "<image>: <why>". */
  skipped: string[]
  /** Measurement problems: missing thresholds, images that couldn't be measured. */
  warnings: string[]
}

export const ANNOTATIONS_EXPORT_FOLDER = 'annotations'
export const MEASUREMENTS_CSV = 'measurements.csv'
export const MEASUREMENTS_WORKBOOK = 'measurements.xlsx'

/**
 * Exports into a new folder inside `parent`. Listed images are always
 * exported; with null, every image with objects or marked done is (an empty
 * annotation file tells if-analysis the image was reviewed and has none).
 * Images are measured from their working files, measured first when those
 * are missing or out of date.
 */
export async function exportProject(
  deps: { projects: ProjectStore; measurements: ProjectMeasurements },
  projectDir: string,
  parent: string,
  imageIds: readonly string[] | null,
): Promise<ProjectExport> {
  const { projects, measurements } = deps
  const project = projects.overview(projectDir)
  const { settings, statuses, thresholds } = project.file
  const images = imageIds
    ? imageIds.map((id) => projects.image(projectDir, id).image)
    : project.images
  const folder = await createFolder(parent, exportFolderName(new Date()))
  const annotations = path.join(folder, ANNOTATIONS_EXPORT_FOLDER)
  const result: ProjectExport = { folder, images: 0, objects: 0, notDone: [], problems: [], skipped: [], warnings: [] }
  const measured: MeasuredObjects[] = []

  for (const image of images) {
    let objects: AnnotationObject[]
    try {
      objects = await projects.readAnnotations(projectDir, image.id)
    } catch (error) {
      // One broken file (or a name another image shares) shouldn't stop the rest.
      result.skipped.push(`${image.name}: ${error instanceof Error ? error.message : error}`)
      continue
    }
    const done = statuses[image.name] === 'done'
    if (!imageIds && objects.length === 0 && !done) continue
    const collection = toExportCollection(objects, {
      // Under the export's column names, as measurements.csv names them (Gen5's well is "sample").
      fields: Object.fromEntries(Object.entries(image.fields).map(([id, value]) => [columnName(settings, id), value])),
      objectProperty: columnName(settings, 'object'),
    })
    await writeFileAtomic(path.join(annotations, annotationFileName(image.name)), `${JSON.stringify(collection)}\n`)
    result.images += 1
    result.objects += objects.length
    if (!done) result.notDone.push(image.name)
    result.problems.push(...exportProblems(objects).map((problem) => `${image.name}: ${problem}`))
    if (objects.length === 0) continue
    try {
      const measurement = await measurements.measure(projectDir, image.id, objects)
      measured.push({ name: image.name, fields: image.fields, measurement })
    } catch (error) {
      result.warnings.push(`${image.name} wasn't measured: ${error instanceof Error ? error.message : error}`)
    }
  }

  const { tables, warnings } = measurementTables(measured, settings, thresholds)
  result.warnings.push(...warnings)
  await writeCsv(path.join(folder, MEASUREMENTS_CSV), tables[0])
  await writeWorkbook(path.join(folder, MEASUREMENTS_WORKBOOK), tables)
  return result
}

/**
 * The folder one export creates, from its local start time (no colons:
 * Finder shows them as slashes), e.g. export-2026-10-09-143205.
 */
export function exportFolderName(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  return `export-${day}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`
}

/** Creates `name` inside `parent`, or `name-2`, `name-3`, … when it exists. */
async function createFolder(parent: string, name: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const folder = path.join(parent, attempt === 1 ? name : `${name}-${attempt}`)
    try {
      await mkdir(folder)
      return folder
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}
