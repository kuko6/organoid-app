import { describe, expect, it } from 'vitest'
import { METRICS } from '../../core/settings/schema'
import { METRIC_GROUPS, scopeHint } from './measurementOptions'

describe('measurement options', () => {
  it('lists every metric of the library once', () => {
    const listed = METRIC_GROUPS.flatMap((group) => group.metrics.map((each) => each.metric))
    expect([...listed].sort()).toEqual([...METRICS].sort())
  })
})

describe('scopeHint', () => {
  it('names the field cutoffs are set per', () => {
    expect(scopeHint('field', 'patient')).toMatch(/^One cutoff per patient and channel\./)
  })
})
