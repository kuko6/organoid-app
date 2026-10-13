import { describe, expect, it } from 'vitest'
import { colourName } from './channelColours'

describe('colourName', () => {
  const palette = [
    { name: 'Blue', hex: '#4c8dff' },
    { name: 'Green', hex: '#3ddc84' },
  ]

  it('names palette colours, ignoring case', () => {
    expect(colourName('#3DDC84', palette)).toBe('Green')
  })

  it('calls anything else custom', () => {
    expect(colourName('#123456', palette)).toBe('Custom')
  })
})
