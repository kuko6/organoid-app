import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DesignTokensSchema, tokensToCss, type DesignTokens } from './designTokens'

const minimal: DesignTokens = {
  color: {
    themes: [
      { id: 'dark', name: 'Dark' },
      { id: 'light', name: 'Light' },
    ],
    tokens: [
      { name: 'surface', value: { dark: '#1b1b1e', light: '#ffffff' } },
      { name: 'stage', value: '#000000' },
      { name: 'focus', value: '{surface}' },
    ],
  },
  type: {
    families: { sans: 'system-ui, sans-serif' },
    groups: [
      {
        name: 'Interface',
        family: 'sans',
        styles: [
          { name: 'body', fontSize: '13px', lineHeight: '18px', fontWeight: 400 },
          { name: 'display', fontSize: '28px', lineHeight: '34px', fontWeight: 600, letterSpacing: '-0.01em' },
        ],
      },
    ],
  },
  spacing: { tokens: [{ name: 'space-1', value: '4px' }] },
}

describe('tokensToCss', () => {
  const css = tokensToCss(minimal)

  it('puts the first theme on :root and only the overrides in later themes', () => {
    expect(css).toContain(":root, [data-theme='dark'] {\n  --surface: #1b1b1e;\n  --stage: #000000;")
    expect(css).toContain("[data-theme='light'] {\n  --surface: #ffffff;\n}")
  })

  it('turns aliases into var()', () => {
    expect(css).toContain('--focus: var(--surface);')
  })

  it('writes type styles as font shorthands, with tracking only where set', () => {
    expect(css).toContain('--type-body: 400 13px/18px var(--font-sans);')
    expect(css).toContain('--type-display-tracking: -0.01em;')
    expect(css).not.toContain('--type-body-tracking')
  })

  it('falls back to a data-theme selector for themes it has no mapping for', () => {
    const extra: DesignTokens = {
      ...minimal,
      color: {
        themes: [...minimal.color.themes, { id: 'contrast', name: 'High contrast' }],
        tokens: [{ name: 'surface', value: { dark: '#1b1b1e', contrast: '#000000' } }],
      },
    }
    expect(tokensToCss(extra)).toContain("[data-theme='contrast'] {\n  --surface: #000000;\n}")
  })
})

describe('tokens.css', () => {
  it('matches design/system/tokens.json (run `npm run design:tokens` after a sync)', () => {
    const json = readFileSync(new URL('../../../design/system/tokens.json', import.meta.url), 'utf8')
    const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
    expect(css).toBe(tokensToCss(DesignTokensSchema.parse(JSON.parse(json))))
  })
})
