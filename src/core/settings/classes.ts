import type { ObjectClass } from './schema'

// Object classes (`settings.segmentation.classes`): which kind each outline
// is, and whether that kind is measured. Objects of a class the settings
// don't list (imported from another tool, or a class since removed) are
// measured, so nothing silently drops out of the numbers. Pure.

type Classes = readonly ObjectClass[]

export function isMeasuredClass(classes: Classes, name: string): boolean {
  return classes.find((each) => each.name === name)?.measured ?? true
}

/** The objects that measurements and exports use. */
export function measuredObjects<T extends { class: string }>(objects: readonly T[], classes: Classes): T[] {
  return objects.filter((object) => isMeasuredClass(classes, object.class))
}

/** The class new objects get, and objects read without one. */
export function defaultClassName(classes: Classes): string {
  return classes[0].name
}

/**
 * The class "exclude" switches an object to: the first unmeasured class, or
 * back to the first measured one for an excluded object. Null when there is
 * no class to switch to.
 */
export function toggledExclusion(classes: Classes, current: string): string | null {
  const measured = isMeasuredClass(classes, current)
  return classes.find((each) => each.measured !== measured)?.name ?? null
}
