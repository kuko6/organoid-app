import { describe, expect, it } from 'vitest'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import type { Prompts } from '../../core/segmentation/prompts'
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

const clicks = (...xs: number[]): Prompts => ({ points: xs.map((x) => ({ x, y: 5, positive: true })), box: null })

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

  it('edits the draft without changing the saved revision', () => {
    const document = setup()
    const id = document.setDraft(square, 'freehand')
    document.previewPoints(id, moved)
    document.commitPoints(id, square)
    expect(document.getSnapshot()).toMatchObject({ revision: 0, draft: { points: moved } })
  })

  it('undoes one click together with the outline it produced', () => {
    const document = setup()
    const one = clicks(1)
    const two = clicks(1, 2)
    document.setPrompts(one)
    const id = document.setPromptDraft(square, one)
    document.setPrompts(two)
    // The answer replaces the draft in place: same id, no step of its own.
    expect(document.setPromptDraft(moved, two)).toBe(id)

    document.undo()
    expect(document.getSnapshot()).toMatchObject({ prompts: one, draft: { id, points: square, prompts: one } })
    document.undo()
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, draft: null, canUndo: false })
    document.redo()
    document.redo()
    expect(document.getSnapshot()).toMatchObject({ prompts: two, draft: { points: moved, prompts: two } })
  })

  it('takes back the last click on Backspace, but nothing else', () => {
    const document = setup([existing])
    document.setPrompts(clicks(1))
    document.setPromptDraft(square, document.getSnapshot().prompts)
    document.commitDraft('Organoid')
    // The last step was keeping the object, not a click.
    expect(document.undoPrompts()).toBe(false)
    expect(document.getSnapshot().objects).toHaveLength(2)

    document.setPrompts(clicks(7))
    expect(document.undoPrompts()).toBe(true)
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, canRedo: true })
    expect(document.undoPrompts()).toBe(false)

    // Cleared clicks (Esc) don't come back on Backspace; Undo is for that.
    document.setPrompts(clicks(7))
    document.clearPrompts()
    expect(document.undoPrompts()).toBe(false)
    document.undo()
    expect(document.getSnapshot().prompts).toEqual(clicks(7))
  })

  it('keeps clicks and their outline together', () => {
    const document = setup()
    const one = clicks(1)
    document.setPrompts(one)
    document.setPromptDraft(square, one)
    // Keeping the outline clears its clicks; undoing brings both back.
    document.commitDraft('Organoid')
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, draft: null })
    document.undo()
    expect(document.getSnapshot()).toMatchObject({ prompts: one, draft: { prompts: one }, objects: [] })

    // Clearing the clicks drops the outline made from them, as one step.
    expect(document.clearPrompts()).toBe(true)
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, draft: null })
    expect(document.clearPrompts()).toBe(false)
    document.undo()
    // So does removing the last click, and deleting the outline clears the clicks.
    document.setPrompts(clicks())
    expect(document.getSnapshot().draft).toBeNull()
    document.undo()
    document.deleteObject(document.getSnapshot().draft!.id)
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, draft: null })

    // A drawn outline replaces clicks that were waiting.
    document.setPrompts(one)
    document.setDraft(square, 'freehand')
    expect(document.getSnapshot()).toMatchObject({ prompts: { points: [] }, draft: { source: 'freehand' } })
  })

  it('records a dragged click as one step', () => {
    const document = setup()
    const before = clicks(1)
    document.setPrompts(before)
    document.previewPrompts(clicks(2))
    document.previewPrompts(clicks(3))
    document.commitPrompts(before)
    expect(document.getSnapshot().prompts).toEqual(clicks(3))
    document.undo()
    expect(document.getSnapshot().prompts).toBe(before)
    // A drag that went nowhere is no step.
    document.commitPrompts(before)
    expect(document.getSnapshot().canRedo).toBe(true)
  })
})
