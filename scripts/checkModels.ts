// Fails unless models/ holds every model the built-in templates name, intact
// (files matching their manifest), so a build can't produce an app that only
// breaks at its first segmentation: models/ is git-ignored.
// Run by `npm run pack` / `npm run dist`; `npm run models:check` alone works too.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { loadModelPackage } from '../src/core/segmentation/modelPackage.ts'

const root = path.join(import.meta.dirname, '..')
const templatesDir = path.join(root, 'src/core/settings/templates')

const names = new Set(
  readdirSync(templatesDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(path.join(templatesDir, file), 'utf8')).segmentation?.model)
    .filter((name): name is string => typeof name === 'string'),
)
if (names.size === 0) {
  console.error(`No built-in template in ${templatesDir} names a model`)
  process.exit(1)
}

for (const name of names) {
  try {
    await loadModelPackage(path.join(root, 'models', name))
    console.log(`Model package ${name}: complete`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
