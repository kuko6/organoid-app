import type { ProjectExport } from '../../core/protocol'

/** Warnings beyond this many are counted, not listed. */
const LISTED_WARNINGS = 3

export type ExportSummary = { text: string; warnings: string[] }

/** What an export did, for the top bar, as sentences without their full stops (the bar joins them). Pure. */
export function exportSummary(result: ProjectExport, folderName: string): ExportSummary {
  // Skipped images had annotations that couldn't be read: worth saying even when nothing else was exported.
  const skipped = result.skipped.length > 0 ? [`Not exported: ${listed(result.skipped)}`] : []
  if (result.images === 0) {
    const text =
      skipped.length > 0 ? 'Nothing was exported' : 'Nothing to export: no image has objects or is marked done'
    return { text, warnings: skipped }
  }
  const images = `${result.images} ${result.images === 1 ? 'image' : 'images'}`
  const objects = `${result.objects} ${result.objects === 1 ? 'object' : 'objects'}`
  const warnings = [
    ...skipped,
    // Other tools take every exported file as a finished review.
    ...(result.notDone.length > 0 ? [`Not marked done: ${listed(result.notDone)}`] : []),
    ...(result.problems.length > 0 ? [`if-analysis will refuse: ${listed(result.problems)}`] : []),
    ...result.warnings,
  ]
  return { text: `Exported ${images} (${objects}) to ${folderName}`, warnings }
}

function listed(items: readonly string[]): string {
  const shown = items.slice(0, LISTED_WARNINGS).join(', ')
  return items.length > LISTED_WARNINGS ? `${shown} and ${items.length - LISTED_WARNINGS} more` : shown
}
