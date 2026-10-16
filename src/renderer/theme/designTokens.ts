import { z } from 'zod'

// The design system's tokens.json (design/system/tokens.json, mirrored from the
// design system artifact) turned into the CSS custom properties the app uses.
// Build-time only: `npm run design:tokens` writes tokens.css with it, and a test
// keeps the committed file in step with the JSON.

/** A value for every theme, or one keyed by theme id; a missing theme inherits the first. */
const themedValue = z.union([z.string(), z.record(z.string(), z.string())])

const token = z.object({ name: z.string(), value: themedValue, usage: z.string().optional() })
const family = z.object({ tokens: z.array(token) })

const typeStyle = z.object({
  name: z.string(),
  fontSize: z.string(),
  lineHeight: z.string(),
  fontWeight: z.union([z.number(), z.string()]),
  letterSpacing: z.string().optional(),
})

export const DesignTokensSchema = z.object({
  color: family.extend({ themes: z.array(z.object({ id: z.string(), name: z.string() })).min(1) }),
  type: z.object({
    families: z.record(z.string(), z.string()),
    groups: z.array(z.object({ name: z.string(), family: z.string(), styles: z.array(typeStyle) })),
  }),
  spacing: family.optional(),
  radius: family.optional(),
  shadow: family.optional(),
  size: family.optional(),
})

export type DesignTokens = z.infer<typeof DesignTokensSchema>

/**
 * Where each theme's values apply. The first theme is the default on `:root`.
 * Dark and light are exclusive (`data-theme` on <html>); colour-blind mode
 * combines with either, so it gets its own attribute instead of a theme id.
 */
export const THEME_SELECTORS: Record<string, string> = {
  dark: ":root, [data-theme='dark']",
  light: "[data-theme='light']",
  safe: "[data-colour-vision='safe']",
}

const HEADER = '/* Generated from design/system/tokens.json by `npm run design:tokens`. Do not edit. */'

/** `{other-token}` is an alias in the design system's format. */
function cssValue(value: string): string {
  const alias = /^\{([A-Za-z0-9][A-Za-z0-9_.-]*)\}$/.exec(value)
  return alias ? `var(--${alias[1]})` : value
}

function valueFor(value: string | Record<string, string>, themeId: string, isFirst: boolean): string | undefined {
  if (typeof value === 'string') return isFirst ? value : undefined
  return value[themeId]
}

function block(selector: string, lines: string[]): string {
  return lines.length === 0 ? '' : `${selector} {\n${lines.map((line) => `  ${line}`).join('\n')}\n}\n`
}

export function tokensToCss(tokens: DesignTokens, selectors: Record<string, string> = THEME_SELECTORS): string {
  const themed = [...tokens.color.tokens, ...(tokens.shadow?.tokens ?? [])]
  const themeBlocks = tokens.color.themes.map((theme, index) => {
    const lines = themed.flatMap((t) => {
      const value = valueFor(t.value, theme.id, index === 0)
      return value === undefined ? [] : [`--${t.name}: ${cssValue(value)};`]
    })
    return block(selectors[theme.id] ?? `[data-theme='${theme.id}']`, lines)
  })

  const plain = [...(tokens.spacing?.tokens ?? []), ...(tokens.radius?.tokens ?? []), ...(tokens.size?.tokens ?? [])]
  const fonts = Object.entries(tokens.type.families).map(([key, stack]) => `--font-${key}: ${stack};`)
  // Type styles as `font` shorthands (`font: var(--type-body)`), plus tracking where a style has it.
  const types = tokens.type.groups.flatMap((group) =>
    group.styles.flatMap((style) => [
      `--type-${style.name}: ${style.fontWeight} ${style.fontSize}/${style.lineHeight} var(--font-${group.family});`,
      ...(style.letterSpacing ? [`--type-${style.name}-tracking: ${style.letterSpacing};`] : []),
    ]),
  )
  const constants = block(':root', [
    ...plain.map((t) => `--${t.name}: ${typeof t.value === 'string' ? t.value : Object.values(t.value)[0]};`),
    ...fonts,
    ...types,
  ])

  return [HEADER, '', ...themeBlocks.filter(Boolean), constants].join('\n')
}
