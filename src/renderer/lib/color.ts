export type Rgb = [number, number, number]

/** "#4c8dff" → [76, 141, 255]; malformed input becomes white. */
export function hexToRgb(hex: string): Rgb {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!match) return [255, 255, 255]
  return [Number.parseInt(match[1], 16), Number.parseInt(match[2], 16), Number.parseInt(match[3], 16)]
}

/** [76, 141, 255] → "rgb(76 141 255)". */
export function rgbToCss([r, g, b]: Rgb): string {
  return `rgb(${r} ${g} ${b})`
}

/** [76, 141, 255] → "#4c8dff". */
export function rgbToHex(rgb: Rgb): string {
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

/** `a` moved `amount` of the way towards `b`, per sRGB channel. */
export function mixRgb(a: Rgb, b: Rgb, amount: number): Rgb {
  return a.map((c, i) => Math.round(c + (b[i] - c) * amount)) as Rgb
}

const toLinear = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** WCAG 2 relative luminance. */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Lightness 0-1, chroma, hue in degrees. */
export type Oklch = [number, number, number]

// OKLab as published by Björn Ottosson; lightness steps in it look even, so
// moving only L keeps a colour's hue and colourfulness as it gets lighter or darker.
export function rgbToOklch(rgb: Rgb): Oklch {
  const [r, g, b] = rgb.map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360]
}

function oklchToLinear([L, C, H]: Oklch): Rgb {
  const A = C * Math.cos((H * Math.PI) / 180)
  const B = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** Back to sRGB; a colour outside it loses chroma (not lightness or hue) until it fits. */
export function oklchToRgb(lch: Oklch): Rgb {
  const fits = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)
  let linear = oklchToLinear(lch)
  if (!fits(linear)) {
    let [lo, hi] = [0, lch[1]]
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (fits(oklchToLinear([lch[0], mid, lch[2]]))) lo = mid
      else hi = mid
    }
    linear = oklchToLinear([lch[0], lo, lch[2]])
  }
  return linear.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255)) as Rgb
}
