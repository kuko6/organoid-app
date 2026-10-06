import { fromFile, type GeoTIFF, type GeoTIFFImage } from 'geotiff'
import { planeLayout, type PageSummary } from './planeLayout'
import { toPixelArray } from './pixels'
import type { PixelArray } from './types'

export type TiffPlane = {
  /** Channel name stated by the file, if any. */
  name: string | null
  width: number
  height: number
  data: PixelArray
}

/** NewSubfileType bit 0 marks reduced-resolution pages. */
const REDUCED_RESOLUTION = 1

/**
 * Decodes the channel planes of one TIFF (plain, ImageJ or OME): one plane
 * per channel at the first z-slice and time point. A page with several
 * samples (RGB) yields one plane per sample.
 */
export async function readTiffPlanes(file: string): Promise<TiffPlane[]> {
  const tiff = await fromFile(file)
  try {
    const pages = await readPages(tiff)
    const description = await pages[0]?.fileDirectory.loadValue('ImageDescription')
    const layout = planeLayout(typeof description === 'string' ? description : undefined, pages.map(summary))

    const planes: TiffPlane[] = []
    for (const [position, index] of layout.pages.entries()) {
      const page = pages[index]
      if (!page) throw new Error(`Page ${index} named by the file's metadata does not exist`)
      const samples = await page.readRasters({ interleave: false })
      const name = layout.names[position]
      samples.forEach((sample, sampleIndex) =>
        planes.push({
          name: samples.length > 1 ? `${name ?? 'Sample'} ${sampleIndex + 1}` : name,
          width: page.getWidth(),
          height: page.getHeight(),
          data: toPixelArray(sample),
        }),
      )
    }
    return planes
  } finally {
    await tiff.close()
  }
}

async function readPages(tiff: GeoTIFF): Promise<GeoTIFFImage[]> {
  const count = await tiff.getImageCount()
  return Promise.all(Array.from({ length: count }, (_, index) => tiff.getImage(index)))
}

function summary(page: GeoTIFFImage): PageSummary {
  const subfileType = page.fileDirectory.getValue('NewSubfileType')
  return {
    width: page.getWidth(),
    height: page.getHeight(),
    reduced: typeof subfileType === 'number' && (subfileType & REDUCED_RESOLUTION) !== 0,
  }
}
