// Decides which pages (IFDs) of a TIFF hold the channels to show, and what the
// channels are called. Pure: it only sees the first page's ImageDescription and
// a summary of every page, so it is unit-tested without TIFF files.
//
// Only the first z-slice and time point are read; z-stacks and time series are
// outside this app's scope (projections are expected).

export type PageSummary = {
  width: number
  height: number
  /** NewSubfileType bit 0: a reduced-resolution (pyramid/thumbnail) page. */
  reduced: boolean
}

export type PlaneLayout = {
  /** Page index per channel, in channel order. */
  pages: number[]
  /** Channel name per entry of `pages`, when the file states one. */
  names: (string | null)[]
}

const OME_ROOT = /<(?:[\w.-]+:)?OME(?=[\s>])/

export function planeLayout(description: string | undefined, pages: readonly PageSummary[]): PlaneLayout {
  if (description && OME_ROOT.test(description)) {
    const ome = omeLayout(description)
    if (ome) return ome
  }
  if (description?.startsWith('ImageJ=')) return imageJLayout(description)
  return fallbackLayout(pages)
}

/**
 * Without metadata, every full-resolution page the size of the first is taken
 * as a channel. Reduced pages (pyramid levels, thumbnails) are skipped.
 */
function fallbackLayout(pages: readonly PageSummary[]): PlaneLayout {
  const [first] = pages
  if (!first) return { pages: [], names: [] }
  const indexes = pages.flatMap((page, index) =>
    !page.reduced && page.width === first.width && page.height === first.height ? [index] : [],
  )
  return { pages: indexes, names: indexes.map(() => null) }
}

/** ImageJ hyperstacks store planes channel-fastest (XYCZT). */
function imageJLayout(description: string): PlaneLayout {
  const channels = Number(/^channels=(\d+)$/m.exec(description)?.[1] ?? 1)
  const pages = Array.from({ length: Math.max(1, channels) }, (_, index) => index)
  return { pages, names: pages.map(() => null) }
}

// --- OME-XML -----------------------------------------------------------------
// Parsed with regexes: the core runs in Node without a DOM parser, and only a
// handful of attributes of the first image (series 0) are needed. Element
// names may carry a namespace prefix (`ome:Pixels`, as tifffile writes them).

function elements(xml: string, name: string): Record<string, string>[] {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${name}(?=[\\s/>])([^>]*)>`, 'g')
  return [...xml.matchAll(pattern)].map((match) => attributes(match[1]))
}

function attributes(source: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [, key, value] of source.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) {
    result[key] = decodeEntities(value)
  }
  return result
}

function decodeEntities(text: string): string {
  return text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
}

function firstImage(xml: string): string | null {
  const start = xml.search(/<(?:[\w.-]+:)?Image(?=[\s>])/)
  if (start < 0) return null
  const end = xml.slice(start).search(/<\/(?:[\w.-]+:)?Image>/)
  return end < 0 ? xml.slice(start) : xml.slice(start, start + end)
}

function omeLayout(xml: string): PlaneLayout | null {
  const image = firstImage(xml)
  if (!image) return null
  const [pixels] = elements(image, 'Pixels')
  if (!pixels) return null

  const channelElements = elements(image, 'Channel')
  const sizeC = channelElements.length || Number(pixels.SizeC ?? 1)
  const sizes: Record<string, number> = {
    C: sizeC,
    Z: Number(pixels.SizeZ ?? 1),
    T: Number(pixels.SizeT ?? 1),
  }
  const names = Array.from({ length: sizeC }, (_, c) => channelElements[c]?.Name ?? null)

  // Explicit plane → IFD mapping, when the writer gives one per plane.
  const tiffData = elements(image, 'TiffData')
  const explicit = new Map<number, number>()
  for (const entry of tiffData) {
    if (entry.FirstC === undefined || entry.IFD === undefined) continue
    if (Number(entry.FirstZ ?? 0) !== 0 || Number(entry.FirstT ?? 0) !== 0) continue
    if (Number(entry.PlaneCount ?? 1) !== 1) continue
    explicit.set(Number(entry.FirstC), Number(entry.IFD))
  }
  if (explicit.size === sizeC) {
    return { pages: names.map((_, c) => explicit.get(c)!), names }
  }

  // Otherwise planes follow DimensionOrder from the first TiffData IFD.
  const order = (pixels.DimensionOrder ?? 'XYZCT').slice(2) // e.g. "ZCT"
  let stride = 1
  for (const dimension of order) {
    if (dimension === 'C') break
    stride *= sizes[dimension] ?? 1
  }
  const base = Number(tiffData[0]?.IFD ?? 0)
  return { pages: names.map((_, c) => base + c * stride), names }
}
