import { describe, expect, it } from 'vitest'
import { unmetClicksNotice } from './promptNotice'

describe('unmetClicksNotice', () => {
  it('says nothing when the outline follows every click', () => {
    expect(unmetClicksNotice({ positive: 0, negative: 0 })).toBeNull()
  })

  it('names the clicks the outline missed by what they were for', () => {
    expect(unmetClicksNotice({ positive: 1, negative: 0 })).toBe(
      "1 click to include is outside the outline: the outline couldn't follow it. Move or remove it, or add more clicks.",
    )
    expect(unmetClicksNotice({ positive: 0, negative: 2 })).toBe(
      "2 clicks to exclude are inside the outline: the outline couldn't follow them. Move or remove them, or add more clicks.",
    )
    expect(unmetClicksNotice({ positive: 2, negative: 1 })).toBe(
      "2 clicks to include are outside the outline and 1 click to exclude is inside it: the outline couldn't follow them. Move or remove them, or add more clicks.",
    )
  })
})
