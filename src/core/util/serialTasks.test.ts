import { describe, expect, it } from 'vitest'
import { SerialTasks } from './serialTasks'

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('SerialTasks', () => {
  it('runs the tasks of one key in the order asked', async () => {
    const tasks = new SerialTasks()
    const done: string[] = []
    const slow = tasks.run('file', async () => {
      await pause(10)
      done.push('first')
    })
    const fast = tasks.run('file', async () => void done.push('second'))
    await Promise.all([slow, fast])
    expect(done).toEqual(['first', 'second'])
  })

  it('does not make one key wait for another', async () => {
    const tasks = new SerialTasks()
    const done: string[] = []
    const slow = tasks.run('a', async () => {
      await pause(10)
      done.push('a')
    })
    await tasks.run('b', async () => void done.push('b'))
    expect(done).toEqual(['b'])
    await slow
  })

  it('reports a failure to its caller and still runs what follows', async () => {
    const tasks = new SerialTasks()
    const failed = tasks.run('file', async () => {
      throw new Error('disk full')
    })
    const next = tasks.run('file', async () => 'written')
    await expect(failed).rejects.toThrow('disk full')
    await expect(next).resolves.toBe('written')
  })

  it('settles after the tasks asked for so far, also when one failed', async () => {
    const tasks = new SerialTasks()
    let written = false
    void tasks.run('file', async () => {
      await pause(10)
      written = true
      throw new Error('disk full')
    }).catch(() => {})
    await tasks.settled('file')
    expect(written).toBe(true)
    await tasks.settled('never used')
  })
})
