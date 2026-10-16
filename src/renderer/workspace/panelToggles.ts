/** The panels the top bar shows and hides over the image. */
export type StagePanel = 'thresholds' | 'measurements'

/**
 * A panel toggle's tooltip: what pressing it does, then its key. Thresholds
 * name the scope they apply to ("patient 5"), since a cutoff set there
 * changes every image with that value.
 */
export function panelToggleTitle(panel: StagePanel, open: boolean, key: string, scope: string | null): string {
  if (panel === 'thresholds') {
    if (open) return `Hide the thresholds (${key})`
    return scope ? `Show the thresholds for ${scope} (${key})` : `Show the thresholds (${key})`
  }
  return `${open ? 'Hide' : 'Show'} this image's measurements (${key})`
}
