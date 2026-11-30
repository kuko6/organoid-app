import type { ProjectExport } from '../../core/protocol'
import { count } from '../lib/words'

/**
 * What an export did, for the top bar: `text` says what was written,
 * `warnings` are counts short enough to fit beside it, and `details` (the
 * tooltip) names every image and problem behind them, one per line. Pure.
 */
export type ExportSummary = { text: string; warnings: string[]; details: string }

export function exportSummary(result: ProjectExport, folderName: string): ExportSummary {
  const { skipped, notDone, problems } = result
  const warnings = [
    // Images whose annotations couldn't be read: worth saying even when nothing else was exported.
    ...(skipped.length > 0 ? [`${count(skipped.length, 'image')} left out`] : []),
    ...(notDone.length > 0 ? [`${count(notDone.length, 'image')} not marked done`] : []),
    ...(problems.length > 0 ? [`${count(problems.length, 'problem')} if-analysis will refuse`] : []),
    ...(result.warnings.length > 0 ? [count(result.warnings.length, 'measurement problem')] : []),
  ]
  const details = [
    ...skipped.map((entry) => `Left out ${entry}`),
    // Other tools take every exported file as a finished review.
    ...(notDone.length > 0
      ? [`Not marked done (other tools take every exported image as checked): ${notDone.join(', ')}`]
      : []),
    ...problems.map((entry) => `if-analysis will refuse ${entry}`),
    ...result.warnings,
  ].join('\n')

  if (result.images === 0) {
    const text = skipped.length > 0 ? 'Nothing was exported' : 'Nothing to export: no image has objects or is marked done'
    return { text, warnings, details }
  }
  const images = count(result.images, 'image')
  const objects = count(result.objects, 'object')
  return { text: `Exported ${images} (${objects}) to ${folderName}`, warnings, details }
}
