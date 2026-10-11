import type { AnnotationObject, AnnotationSource, Point } from '../../core/annotations/types'
import type { Prompts } from '../../core/segmentation/prompts'

// One image's annotations while it is being worked on: the committed objects
// plus at most one draft, with undo/redo over both. A plain store
// (subscribe/getSnapshot) so React reads it with useSyncExternalStore and
// persistence can listen without React.
//
// - The draft is the outline being worked on (dashed on screen). It is never
//   saved; committing turns it into an object with the next index.
// - Every committed change records one history entry. Live previews (vertex
//   drags) don't, so a cancelled drag never clears the redo branch.
// - `revision` counts changes to the committed objects; persistence saves
//   whenever it moves. Draft-only changes leave it alone.

const MAX_HISTORY = 100

export type Draft = {
  id: string
  points: Point[]
  source: AnnotationSource
  /** The prompts a model outline came from; committed with it. */
  prompts?: Prompts
  createdAt: string
}

type Contents = { objects: AnnotationObject[]; draft: Draft | null }

export type AnnotationDocumentState = Contents & {
  revision: number
  canUndo: boolean
  canRedo: boolean
}

export type AnnotationDocument = {
  getSnapshot(): AnnotationDocumentState
  subscribe(listener: () => void): () => void
  /** Makes `points` the draft, replacing any existing one. */
  setDraft(points: Point[], source: AnnotationSource, prompts?: Prompts): string
  discardDraft(): void
  /** Turns the draft into an object of `className`; returns it, or null without a draft. */
  commitDraft(className: string): AnnotationObject | null
  deleteObject(id: string): void
  /** Changes a committed object's class (one history entry). */
  setClass(id: string, className: string): void
  /**
   * Geometry not recorded in history: live drags, and an outline's final
   * shape just before the gesture or commit that records it.
   */
  previewPoints(id: string, points: Point[]): void
  /** Ends a gesture: records one history entry that undoes back to `before`. */
  commitPoints(id: string, before: Point[]): void
  /** Cancels a gesture: puts `before` back without touching history. */
  restorePoints(id: string, before: Point[]): void
  undo(): void
  redo(): void
}

export function createAnnotationDocument(
  objects: AnnotationObject[],
  options: { now?: () => string; newId?: () => string } = {},
): AnnotationDocument {
  const now = options.now ?? (() => new Date().toISOString())
  const newId = options.newId ?? (() => globalThis.crypto.randomUUID())

  let contents: Contents = { objects, draft: null }
  let history: Contents[] = []
  let future: Contents[] = []
  let revision = 0
  let snapshot = makeSnapshot()
  const listeners = new Set<() => void>()

  function makeSnapshot(): AnnotationDocumentState {
    return { ...contents, revision, canUndo: history.length > 0, canRedo: future.length > 0 }
  }

  function publish() {
    snapshot = makeSnapshot()
    for (const listener of listeners) listener()
  }

  /** Records `before` as one undo step and moves to `next`. */
  function record(next: Contents, before: Contents = contents) {
    history = [...history, before].slice(-MAX_HISTORY)
    future = []
    if (next.objects !== contents.objects || before.objects !== contents.objects) revision += 1
    contents = next
    publish()
  }

  function withPoints(id: string, points: Point[], stamp: boolean): Contents {
    const { draft } = contents
    if (draft?.id === id) return { ...contents, draft: { ...draft, points } }
    return {
      ...contents,
      objects: contents.objects.map((object) =>
        object.id === id ? { ...object, points, ...(stamp ? { updatedAt: now() } : {}) } : object,
      ),
    }
  }

  function pointsOf(id: string): Point[] | null {
    if (contents.draft?.id === id) return contents.draft.points
    return contents.objects.find((object) => object.id === id)?.points ?? null
  }

  function restorePoints(id: string, before: Point[]) {
    if (!pointsOf(id)) return
    contents = withPoints(id, before, false)
    publish()
  }

  function step(from: Contents[], to: Contents[]): [Contents[], Contents[]] | null {
    const target = from[from.length - 1]
    if (!target) return null
    const changedObjects = target.objects !== contents.objects
    const result: [Contents[], Contents[]] = [from.slice(0, -1), [...to, contents].slice(-MAX_HISTORY)]
    contents = target
    if (changedObjects) revision += 1
    return result
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    setDraft(points, source, prompts) {
      const draft: Draft = { id: newId(), points, source, ...(prompts ? { prompts } : {}), createdAt: now() }
      record({ ...contents, draft })
      return draft.id
    },

    discardDraft() {
      if (contents.draft) record({ ...contents, draft: null })
    },

    commitDraft(className) {
      const { draft } = contents
      if (!draft) return null
      const timestamp = now()
      const object: AnnotationObject = {
        id: draft.id,
        // One more than the highest index present: numbers stay stable while
        // objects are edited or deleted around them.
        index: Math.max(0, ...contents.objects.map((existing) => existing.index)) + 1,
        class: className,
        source: draft.source,
        points: draft.points,
        ...(draft.prompts ? { prompts: draft.prompts } : {}),
        createdAt: draft.createdAt,
        updatedAt: timestamp,
      }
      record({ objects: [...contents.objects, object], draft: null })
      return object
    },

    deleteObject(id) {
      if (contents.draft?.id === id) {
        record({ ...contents, draft: null })
      } else if (contents.objects.some((object) => object.id === id)) {
        record({ ...contents, objects: contents.objects.filter((object) => object.id !== id) })
      }
    },

    setClass(id, className) {
      const target = contents.objects.find((object) => object.id === id)
      if (!target || target.class === className) return
      record({
        ...contents,
        objects: contents.objects.map((object) =>
          object.id === id ? { ...object, class: className, updatedAt: now() } : object,
        ),
      })
    },

    previewPoints(id, points) {
      if (points.length < 3 || !pointsOf(id)) return
      contents = withPoints(id, points, false)
      publish()
    },

    commitPoints(id, before) {
      const current = pointsOf(id)
      if (!current) return
      if (samePoints(current, before)) {
        restorePoints(id, before)
        return
      }
      // History gets the document as it was before the gesture began.
      record(withPoints(id, current, true), withPoints(id, before, false))
    },

    restorePoints,

    undo() {
      const moved = step(history, future)
      if (!moved) return
      ;[history, future] = moved
      publish()
    },

    redo() {
      const moved = step(future, history)
      if (!moved) return
      ;[future, history] = moved
      publish()
    },
  }
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((point, index) => point[0] === b[index][0] && point[1] === b[index][1])
}
