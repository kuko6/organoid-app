import { describe, expect, it } from 'vitest'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import type { FoundObject } from '../../core/protocol'
import { createAnnotationDocument, type AnnotationDocument } from './annotationDocument'
import { OutlineAllRun, outlineTargets, type OutlineAllProgress } from './outlineAll'

const square: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]

const found = (doubtful = false): FoundObject => ({
  points: square,
  prompts: { points: [{ x: 5, y: 5, positive: true }], box: [0, 0, 10, 10] },
  score: 0.9,
  doubtful,
})

const kept: AnnotationObject = {
  id: 'kept',
  index: 1,
  class: 'Spheroid',
  source: 'prompt',
  points: square,
  createdAt: 't0',
  updatedAt: 't0',
}

/** A run over images whose answers come from `answers` (a value, an error, or a promise to settle later). */
function setup(answers: Record<string, FoundObject[] | Error | Promise<FoundObject[]>>, existing: Record<string, AnnotationObject[]> = {}) {
  const documents = new Map<string, AnnotationDocument>()
  const asked: string[] = []
  const progress: OutlineAllProgress[] = []
  const images = Object.keys(answers).map((name) => ({ id: `id-${name}`, name }))
  const run = new OutlineAllRun(
    images,
    {
      async open(imageId) {
        let document = documents.get(imageId)
        if (!document) {
          document = createAnnotationDocument(existing[imageId] ?? [])
          documents.set(imageId, document)
        }
        return document
      },
      async find(imageId) {
        asked.push(imageId)
        const answer = answers[imageId.slice('id-'.length)]
        if (answer instanceof Error) throw answer
        return answer
      },
    },
    'Spheroid',
    (update) => progress.push(update),
  )
  const objects = (name: string) => documents.get(`id-${name}`)?.getSnapshot().objects ?? []
  return { run, documents, asked, progress, objects }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => (resolve = settle))
  return { promise, resolve }
}

describe('Outline all images', () => {
  it('goes through the images not done and without objects, in order', () => {
    const images = ['A1', 'A2', 'A3', 'A4'].map((name) => ({ id: `id-${name}`, name, fields: { roi: name } }))
    expect(outlineTargets(images, { A2: 'done' }, { A3: 2, A4: 0 })).toEqual([
      { id: 'id-A1', name: 'A1' },
      { id: 'id-A4', name: 'A4' },
    ])
  })

  it('outlines each untouched image in turn and says how it went', async () => {
    const { run, progress, objects } = setup({ A1: [found()], A2: [], A3: [found(), found(true)] })
    const outcome = await run.run()
    expect(outcome).toMatchObject({
      running: false,
      stopped: false,
      total: 3,
      done: 3,
      outlined: ['A1', 'A3'],
      empty: ['A2'],
      doubtful: ['A3'],
      skipped: [],
      failed: [],
    })
    expect(objects('A1')).toMatchObject([{ index: 1, source: 'auto', class: 'Spheroid', prompts: found().prompts }])
    expect(objects('A3').map((object) => object.index)).toEqual([1, 2])
    // The unsure outline keeps its mark, saved with it, for the image list.
    expect(objects('A3').map((object) => object.doubtful)).toEqual([undefined, true])
    expect(progress[0]).toMatchObject({ running: true, done: 0 })
    expect(progress.map((step) => step.done)).toContain(2)
  })

  it('leaves alone an image with objects, and one someone starts on while it waits', async () => {
    const answer = deferred<FoundObject[]>()
    const { run, asked, documents, objects } = setup(
      { A1: [found()], A2: answer.promise, A3: [found()] },
      { 'id-A1': [kept] },
    )
    const running = run.run()
    await new Promise((settle) => setTimeout(settle, 0))
    expect(asked).toEqual(['id-A2'])
    // The person draws on A2 before its answer arrives.
    documents.get('id-A2')!.setDraft(square, 'freehand')
    answer.resolve([found()])
    const outcome = await running
    expect(outcome.skipped).toEqual(['A1', 'A2'])
    expect(outcome.outlined).toEqual(['A3'])
    expect(objects('A1')).toEqual([kept])
    expect(objects('A2')).toEqual([])
  })

  it('stops between images and drops an answer still on its way', async () => {
    const answer = deferred<FoundObject[]>()
    const { run, asked, objects } = setup({ A1: answer.promise, A2: [found()] })
    const running = run.run()
    await new Promise((settle) => setTimeout(settle, 0))
    run.stop()
    answer.resolve([found()])
    const outcome = await running
    expect(outcome).toMatchObject({ running: false, stopped: true, done: 0, outlined: [] })
    expect(objects('A1')).toEqual([])
    expect(asked).toEqual(['id-A1'])
  })

  it('carries on after an image fails', async () => {
    const { run } = setup({ A1: new Error('The model input channel "BF" isn\'t in this image.'), A2: [found()] })
    const outcome = await run.run()
    expect(outcome.failed).toEqual([{ name: 'A1', error: 'The model input channel "BF" isn\'t in this image.' }])
    expect(outcome).toMatchObject({ outlined: ['A2'], done: 2, stopped: false })
  })
})
