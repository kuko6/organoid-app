import { describe, expect, it } from 'vitest'
import { isTypeAheadKey, moveActive, typeAheadMatch } from './menuNavigation'

describe('moveActive', () => {
  const enabled = [true, false, true, true]

  it('steps over disabled rows', () => {
    expect(moveActive('ArrowDown', 0, enabled)).toBe(2)
    expect(moveActive('ArrowUp', 2, enabled)).toBe(0)
  })

  it('stops at the ends instead of wrapping', () => {
    expect(moveActive('ArrowDown', 3, enabled)).toBe(3)
    expect(moveActive('ArrowUp', 0, enabled)).toBe(0)
  })

  it('goes to the first enabled row from nowhere', () => {
    expect(moveActive('ArrowDown', -1, [false, true])).toBe(1)
  })

  it('jumps to the first and last enabled rows', () => {
    expect(moveActive('Home', 3, [false, true, true, false])).toBe(1)
    expect(moveActive('End', 1, [false, true, true, false])).toBe(2)
  })

  it('leaves other keys alone', () => {
    expect(moveActive('Enter', 0, enabled)).toBeUndefined()
  })
})

describe('typeAheadMatch', () => {
  const labels = ['Brightfield', 'DAPI', 'dsRed', 'GFP', 'Disabled']
  const enabled = [true, true, true, true, false]

  it('finds a row by its first letters, ignoring case', () => {
    expect(typeAheadMatch('g', labels, enabled, 0)).toBe(3)
    expect(typeAheadMatch('ds', labels, enabled, 0)).toBe(2)
  })

  it('keeps the active row while a longer query still matches it', () => {
    expect(typeAheadMatch('da', labels, enabled, 1)).toBe(1)
  })

  it('cycles through rows sharing a repeated letter, around the end', () => {
    expect(typeAheadMatch('d', labels, enabled, 0)).toBe(1)
    expect(typeAheadMatch('dd', labels, enabled, 1)).toBe(2)
    expect(typeAheadMatch('ddd', labels, enabled, 2)).toBe(1)
  })

  it('skips disabled rows and finds nothing for no match', () => {
    expect(typeAheadMatch('disa', labels, enabled, 0)).toBeUndefined()
    expect(typeAheadMatch('x', labels, enabled, 0)).toBeUndefined()
    expect(typeAheadMatch('', labels, enabled, 0)).toBeUndefined()
  })
})

describe('isTypeAheadKey', () => {
  const plain = { metaKey: false, ctrlKey: false, altKey: false }

  it('takes printable characters only', () => {
    expect(isTypeAheadKey({ key: 'a', ...plain })).toBe(true)
    expect(isTypeAheadKey({ key: ' ', ...plain })).toBe(false)
    expect(isTypeAheadKey({ key: 'ArrowDown', ...plain })).toBe(false)
    expect(isTypeAheadKey({ key: 'a', ...plain, metaKey: true })).toBe(false)
  })
})
