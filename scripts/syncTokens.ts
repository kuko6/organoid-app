// Writes src/renderer/theme/tokens.css from design/system/tokens.json.
// Run after syncing the design system into design/system: `npm run design:tokens`.
import { readFileSync, writeFileSync } from 'node:fs'
import { DesignTokensSchema, tokensToCss } from '../src/renderer/theme/designTokens.ts'

const source = new URL('../design/system/tokens.json', import.meta.url)
const target = new URL('../src/renderer/theme/tokens.css', import.meta.url)

const tokens = DesignTokensSchema.parse(JSON.parse(readFileSync(source, 'utf8')))
writeFileSync(target, tokensToCss(tokens))
console.log(`Wrote ${target.pathname}`)
