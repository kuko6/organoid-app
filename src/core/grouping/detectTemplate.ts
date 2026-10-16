import type { Settings } from '../settings/schema'
import { groupFiles } from './groupFiles'

export type TemplateFit = {
  template: Settings
  /** Files the template's file types, rules and pattern match. */
  files: number
  images: number
  complete: number
  issues: number
}

/**
 * Rank templates by how well they explain a folder: complete images count for
 * a template, issues against it. No template is special-cased, so a template a
 * user saved competes on equal terms with the built-in ones.
 */
export function rankTemplates(paths: readonly string[], templates: readonly Settings[]): TemplateFit[] {
  return templates
    .map((template) => {
      const result = groupFiles(paths, template)
      return {
        template,
        files: result.files.length,
        images: result.images.length,
        complete: result.images.filter((image) => image.missing.length === 0).length,
        issues: result.issues.length,
      }
    })
    .sort((a, b) => b.complete - b.issues - (a.complete - a.issues) || b.images - a.images)
}
