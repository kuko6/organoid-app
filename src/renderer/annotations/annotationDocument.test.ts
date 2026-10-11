import { describe, expect, it } from 'vitest'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import { createAnnotationDocument } from './annotationDocument'

const square: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
]
const moved: Point[] = square.map(([x, y]) => [x + 5, y])

const existing: AnnotationObject = {
  id: 'old',
  index: 4,
  class: 'Organoid',
  source: 'polygon',
  points: square,
  createdAt: 't0',
  updatedAt: 't0',
}

function setup(objects: AnnotationObject[] = []) {
  let ids = 0
  return createAnnotationDocument(objects, { now: () => 'now', newId: () => `new-${++ids}` })
}

describe('annotation document', () => {
  it('commits a draft as the next index without touching revision until then', () => {
    const document = setup([existing])
    document.setDraft(square, 'freehand')
    expect(document.getSnapshot()).toMatchObject({ revision: 0, draft: { id: 'new-1' } })

    const committed = document.commitDraft('Organoid')
    expect(committed).toMatchObject({ id: 'new-1', index: 5, source: 'freehand', class: 'Organoid' })
    expect(document.getSnapshot()).toMatchObject({ revision: 1, draft: null })
    expect(document.getSnapshot().objects).toHaveLength(2)
    expect(document.commitDraft('Organoid')).toBeNull()
  })

  it('undoes and redoes commits, drafts and deletes', () => {
    const document = setup()
    document.setDraft(square, 'polygon')
    document.commitDraft('Organoid')
    document.deleteObject('new-1')
    expect(document.getSnapshot().objects).toEqual([])

    document.undo()
    expect(document.getSnapshot().objects).toHaveLength(1)
    document.undo()
    expect(document.getSnapshot()).toMatchObject({ objects: [], draft: { id: 'new-1' } })
    document.undo()
    expect(document.getSnapshot()).toMatchObject({ draft: null, canUndo: false, canRedo: true })
    document.redo()
    document.redo()
    expect(document.getSnapshot().objects).toHaveLength(1)
  })

  it('previews geometry without history and records one step per gesture', () => {
    const document = setup([existing])
    document.previewPoints('old', moved)
    expect(document.getSnapshot()).toMatchObject({ canUndo: false, revision: 0 })
    document.commitPoints('old', square)
    expect(document.getSnapshot()).toMatchObject({ canUndo: true, revision: 1 })
    expect(document.getSnapshot().objects[0]).toMatchObject({ points: moved, updatedAt: 'now' })

    document.undo()
    expect(document.getSnapshot().objects[0].points).toEqual(square)
  })

  it('cancelling a drag keeps the redo branch', () => {
    const document = setup([existing])
    document.deleteObject('old')
    document.undo()
    document.previewPoints('old', moved)
    document.restorePoints('old', square)
    expect(document.getSnapshot()).toMatchObject({ canRedo: true })
    expect(document.getSnapshot().objects[0].points).toEqual(square)
  })

  it('changes an object\'s class as one undoable step', () => {
    const document = setup([existing])
    document.setClass('old', 'Excluded')
    expect(document.getSnapshot()).toMatchObject({ revision: 1, objects: [{ class: 'Excluded', updatedAt: 'now' }] })
    document.setClass('old', 'Excluded')
    expect(document.getSnapshot().revision).toBe(1)
    document.undo()
    expect(document.getSnapshot().objects[0].class).toBe('Organoid')
  })

  it('edits the draft without changing the saved revision', () => {
    const document = setup()
    const id = document.setDraft(square, 'freehand')
    document.previewPoints(id, moved)
    document.commitPoints(id, square)
    expect(document.getSnapshot()).toMatchObject({ revision: 0, draft: { points: moved } })
  })
})
