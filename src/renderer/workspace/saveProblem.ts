import type { ProjectPart } from './useProjectFile'

/** The parts of the project file as the top bar names them. */
const PART_NAMES: Record<ProjectPart, string> = {
  display: 'channel display',
  statuses: 'done marks',
  lastImage: 'the open image',
  thresholds: 'thresholds',
  settings: 'settings',
}

/**
 * What the top bar shows after "Not saved:": the images whose outlines and
 * the parts of the project that failed to save, then the reason (the first
 * one; they usually share a cause, like a full or disconnected disk). Null
 * when everything is saved.
 */
export function saveProblem(
  images: readonly { id: string; name: string }[],
  outlines: ReadonlyMap<string, string>,
  parts: ReadonlyMap<ProjectPart, string>,
): string | null {
  const reason = [...outlines.values(), ...parts.values()][0]
  if (reason === undefined) return null
  const name = images.find((image) => outlines.has(image.id))?.name
  const what = [
    ...(outlines.size === 0 ? [] : [`outlines of ${outlines.size === 1 ? (name ?? '1 image') : `${outlines.size} images`}`]),
    ...[...parts.keys()].map((part) => PART_NAMES[part]),
  ]
  return `${what.join(', ')} (${reason})`
}
