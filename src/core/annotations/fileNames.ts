// File names derived from image names (annotations/<stem>.geojson,
// measurements/<stem>.json, the export's annotations/). Kept apart from
// annotationFiles.ts, which reads and writes, so the names stay Node-free and
// usable wherever image names are computed. Pure.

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
