import { describe, expect, it } from 'vitest'
import { cachedLoader } from './promiseCache'

describe('promise cache', () => {
  it('shares in-flight loads, evicts the least recently used and retries failures', async () => {
    const calls: string[] = []
    let fail = true
    const cache = cachedLoader(async (id) => {
      calls.push(id)
      if (id === 'bad' && fail) throw new Error('nope')
      return { id }
    }, 2)

    await Promise.all([cache.get('a'), cache.get('a')])
    await cache.get('b')
    await cache.get('a') // a is now the most recent; b is next to go
    await cache.get('c')
    await cache.get('a')
    await cache.get('b')
    expect(calls).toEqual(['a', 'b', 'c', 'b'])

    await expect(cache.get('bad')).rejects.toThrow('nope')
    fail = false
    await expect(cache.get('bad')).resolves.toMatchObject({ id: 'bad' })
  })
})
