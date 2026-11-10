// Fails when models/ has no complete model package, so a build can't produce an
// app that only breaks at its first segmentation (models/ is git-ignored).
// Run by `npm run pack` / `npm run dist`; `npm run models:check` alone works too.
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const modelsDir = path.join(import.meta.dirname, '..', 'models')
const REQUIRED = ['manifest.json', 'encoder.onnx', 'prompt_decoder.onnx']

const folders = existsSync(modelsDir)
  ? readdirSync(modelsDir).filter((name) => statSync(path.join(modelsDir, name)).isDirectory())
  : []

const problems: string[] = []
for (const name of folders) {
  const missing = REQUIRED.filter((file) => !existsSync(path.join(modelsDir, name, file)))
  if (missing.length > 0) problems.push(`models/${name} lacks ${missing.join(', ')}`)
}
if (folders.length === 0) problems.push('models/ has no model package')

if (problems.length > 0) {
  console.error(problems.join('\n'))
  console.error(
    'Export a package with if-analysis: uv run --with onnx --with onnxruntime python -m ' +
      'model_export.export_sam_onnx --output models/<name>',
  )
  process.exit(1)
}
console.log(`Model packages: ${folders.join(', ')}`)
