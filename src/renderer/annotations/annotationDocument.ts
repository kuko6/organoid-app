import type { AnnotationObject, AnnotationSource, Point } from '../../core/annotations/types'
import { NO_PROMPTS, hasPrompts, type Prompts } from '../../core/segmentation/prompts'

// One image's annotations while it is being worked on: the committed objects,
// at most one draft and the Click tool's prompts, with undo/redo over all
// three. A plain store
// (subscribe/getSnapshot) so React reads it with useSyncExternalStore and
// persistence can listen without React.
//
// - The draft is the outline being worked on (dashed on screen). It is never
//   saved; committing turns it into an object with the next index.
// - Every committed change records one history entry. Live previews (vertex
//   drags) don't, so a cancelled drag never clears the redo branch.
// - `revision` counts changes to the committed objects; persistence saves
//   whenever it moves. Draft-only changes leave it alone.
// - The prompts are the clicks (and box) of the object being made. Each change
//   to them is one step, and the model's outline for them is not a step of its
//   own: it belongs to the click that asked for it. So undo takes back one
//   click together with its outline, and a model draft never outlives its
//   clicks: clearing them drops it, keeping it or drawing another clears them.

const MAX_HISTORY = 100

export type Draft = {
  id: string
  points: Point[]
  source: AnnotationSource
  /** The prompts a model outline came from; committed with it. */
  prompts?: Prompts
  createdAt: string
}

/** An outline made elsewhere, to be added as an object. */
export type NewOutline = {
  points: Point[]
  source: AnnotationSource
  prompts?: Prompts
  /** Outline all images wasn't sure of it (AnnotationObject.doubtful). */
  doubtful?: boolean
}

type Contents = { objects: AnnotationObject[]; draft: Draft | null; prompts: Prompts }

export type AnnotationDocumentState = Contents & {
  revision: number
  canUndo: boolean
  canRedo: boolean
}

export type AnnotationDocument = {
  getSnapshot(): AnnotationDocumentState
  subscribe(listener: () => void): () => void
  /** Makes a drawn outline the draft, replacing any existing one; prompts left over go. */
  setDraft(points: Point[], source: AnnotationSource): string
  /**
   * Shows a model's outline for `prompts` as the draft. Not recorded: undo
   * goes back to before the click that asked for it. A model draft being
   * replaced keeps its id, so it stays selected.
   */
  setPromptDraft(points: Point[], prompts: Prompts): string
  discardDraft(): void
  /** One step: a click added, removed or flipped, or the box drawn. */
  setPrompts(prompts: Prompts): void
  /** A point's position while it is dragged; not recorded. */
  previewPrompts(prompts: Prompts): void
  /** Ends a drag: records one step that undoes back to `before`. */
  commitPrompts(before: Prompts): void
  /** Drops the prompts and the model draft made from them, as one step; false when there were none. */
  clearPrompts(): boolean
  /**
   * Undoes the last step if it was a change to the prompts that are there
   * (Backspace in the Click tool takes back a click); false when there are
   * none or the last step was something else.
   */
  undoPrompts(): boolean
  /** Turns the draft into an object of `className`; returns it, or null without a draft. */
  commitDraft(className: string): AnnotationObject | null
  /**
   * Adds finished outlines (Outline all images) as objects of `className`
   * with the next indexes, in one step, so Undo takes them all back.
   */
  addObjects(outlines: readonly NewOutline[], className: string): AnnotationObject[]
  deleteObject(id: string): void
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

  let contents: Contents = { objects, draft: null, prompts: NO_PROMPTS }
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
      objects: contents.objects.map((object) => (object.id === id ? (stamp ? edited(object, points, now()) : { ...object, points }) : object)),
    }
  }

  /** `prompts` in place; without any, the model draft made from them goes too. */
  function withPrompts(prompts: Prompts): Contents {
    if (hasPrompts(prompts)) return { ...contents, prompts }
    return { ...contents, prompts: NO_PROMPTS, draft: contents.draft?.source === 'prompt' ? null : contents.draft }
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

  function undo() {
    const moved = step(history, future)
    if (!moved) return
    ;[history, future] = moved
    publish()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    setDraft(points, source) {
      const draft: Draft = { id: newId(), points, source, createdAt: now() }
      record({ ...contents, draft, prompts: NO_PROMPTS })
      return draft.id
    },

    setPromptDraft(points, prompts) {
      const replaced = contents.draft?.source === 'prompt' ? contents.draft : null
      const draft: Draft = {
        id: replaced?.id ?? newId(),
        points,
        source: 'prompt',
        prompts,
        createdAt: replaced?.createdAt ?? now(),
      }
      contents = { ...contents, draft }
      publish()
      return draft.id
    },

    setPrompts(prompts) {
      record(withPrompts(prompts))
    },

    previewPrompts(prompts) {
      contents = { ...contents, prompts }
      publish()
    },

    commitPrompts(before) {
      if (before !== contents.prompts) record(contents, { ...contents, prompts: before })
    },

    clearPrompts() {
      if (!hasPrompts(contents.prompts)) return false
      record(withPrompts(NO_PROMPTS))
      return true
    },

    undoPrompts() {
      const target = history[history.length - 1]
      if (!target || !hasPrompts(contents.prompts)) return false
      if (target.objects !== contents.objects || target.prompts === contents.prompts) return false
      undo()
      return true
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
      record({ objects: [...contents.objects, object], draft: null, prompts: NO_PROMPTS })
      return object
    },

    addObjects(outlines, className) {
      if (outlines.length === 0) return []
      const timestamp = now()
      const first = Math.max(0, ...contents.objects.map((existing) => existing.index)) + 1
      const added = outlines.map(
        (outline, order): AnnotationObject => ({
          id: newId(),
          index: first + order,
          class: className,
          source: outline.source,
          points: outline.points,
          ...(outline.prompts ? { prompts: outline.prompts } : {}),
          ...(outline.doubtful ? { doubtful: true } : {}),
          createdAt: timestamp,
          updatedAt: timestamp,
        }),
      )
      record({ ...contents, objects: [...contents.objects, ...added] })
      return added
    },

    deleteObject(id) {
      if (contents.draft?.id === id) {
        // A model draft takes its prompts with it.
        record({ ...contents, draft: null, prompts: contents.draft.source === 'prompt' ? NO_PROMPTS : contents.prompts })
      } else if (contents.objects.some((object) => object.id === id)) {
        record({ ...contents, objects: contents.objects.filter((object) => object.id !== id) })
      }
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

    undo,

    redo() {
      const moved = step(future, history)
      if (!moved) return
      ;[future, history] = moved
      publish()
    },
  }
}

/**
 * The object with a finished change to its outline. Someone has looked at
 * it now, so Outline all images' doubt goes.
 */
function edited(object: AnnotationObject, points: Point[], updatedAt: string): AnnotationObject {
  const { doubtful: _checked, ...rest } = object
  return { ...rest, points, updatedAt }
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((point, index) => point[0] === b[index][0] && point[1] === b[index][1])
}
