import { useCallback, useEffect, useRef, useState } from 'react'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import type { SegmentationInputs } from '../../core/protocol'
import { hasPrompts, type Prompts } from '../../core/segmentation/prompts'
import { callCore, errorText } from '../lib/coreClient'
import { unmetClicksNotice } from './promptNotice'

/**
 * Asks the core's model for an outline from the Click tool's prompts: on `S`
 * (`segment()`), or on every prompt change when the project segments on
 * prompt. While the tool is in use, the open image and the next one are
 * encoded in the background so answers come quickly.
 *
 * An answer is shown only if the prompts and input channels are still the
 * ones it was asked for: Esc, another click or a channel switch while it
 * runs makes it stale. So only one request runs at a time: whatever is asked
 * meanwhile becomes a single request for the newest prompts once it returns,
 * instead of a queue of answers nobody will see.
 */
export function usePromptSegmentation(args: {
  projectDir: string
  /** The open image once its annotations are ready, else null. */
  imageId: string | null
  nextImageId: string | null
  /** The Click tool is selected. */
  active: boolean
  prompts: Prompts
  /** The image's committed outlines; the core keeps new outlines out of them when the overlap rule says so. */
  objects: readonly AnnotationObject[]
  /** Moves whenever the committed objects change (not during drags). */
  objectsRevision: number
  /** Which channel feeds each model input. */
  inputs: SegmentationInputs
  segmentOn: 'key' | 'prompt'
  /**
   * Counts edits to existing points. When it changes while the draft is the
   * model's outline, the outline is redone: the point was moved to fix it.
   */
  promptEdits: number
  hasPromptDraft: boolean
  /**
   * A point is being dragged. Segmenting on prompt waits for the drop: every
   * pointer move is a new prompt, and the model can't keep up with them.
   */
  promptDragging: boolean
  onResult: (points: Point[], prompts: Prompts) => void
}) {
  const { projectDir, imageId, nextImageId, active, prompts, segmentOn, objectsRevision, promptDragging } = args
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Set when the outline couldn't honour every point (the closest one is shown). */
  const [notice, setNotice] = useState<string | null>(null)
  const latestPrompts = useRef(prompts)
  latestPrompts.current = prompts
  // Settings objects are rebuilt on every save; compare inputs by content.
  const inputsKey = JSON.stringify(args.inputs)
  const latestInputs = useRef(inputsKey)
  latestInputs.current = inputsKey
  const onResult = useRef(args.onResult)
  onResult.current = args.onResult
  const latestObjects = useRef(args.objects)
  latestObjects.current = args.objects

  useEffect(() => {
    setError(null)
    setNotice(null)
  }, [imageId, prompts, inputsKey])

  useEffect(() => {
    if (!active || !imageId) return
    const inputs = JSON.parse(inputsKey) as SegmentationInputs
    // Failures (e.g. no model installed) repeat, with their message, on segment.
    void callCore('prepareSegmentation', { projectDir, imageId, inputs }).catch(() => {})
    if (nextImageId) void callCore('prepareSegmentation', { projectDir, imageId: nextImageId, inputs }).catch(() => {})
  }, [active, imageId, nextImageId, projectDir, inputsKey])

  /** A request is with the core, and another was asked for meanwhile. */
  const request = useRef({ running: false, again: false })
  const latestSegment = useRef<() => boolean>(() => false)
  useEffect(
    () => () => {
      // Unmounted: the request still out must not start another.
      latestSegment.current = () => false
    },
    [],
  )

  const segment = useCallback((): boolean => {
    const asked = latestPrompts.current
    const askedInputs = latestInputs.current
    if (!imageId || !hasPrompts(asked)) return false
    if (request.current.running) {
      request.current.again = true
      return true
    }
    const current = () => latestPrompts.current === asked && latestInputs.current === askedInputs
    request.current = { running: true, again: false }
    setBusy(true)
    const objects = latestObjects.current.map((object) => object.points)
    callCore('segment', { projectDir, imageId, inputs: JSON.parse(askedInputs), prompts: asked, objects })
      .then(
        (result) => {
          if (!current()) return
          onResult.current(result.points, asked)
          setNotice(unmetClicksNotice(result.unmetPoints))
        },
        (cause: unknown) => {
          if (current()) setError(errorText(cause))
        },
      )
      .finally(() => {
        const { again } = request.current
        request.current = { running: false, again: false }
        setBusy(false)
        // The newest prompts, image and objects, whatever was asked in between.
        if (again) latestSegment.current()
      })
    return true
  }, [imageId, projectDir])
  useEffect(() => {
    latestSegment.current = segment
  }, [segment])

  const hasPromptDraft = useRef(args.hasPromptDraft)
  hasPromptDraft.current = args.hasPromptDraft
  const { promptEdits } = args
  useEffect(() => {
    if (promptEdits > 0 && active && segmentOn === 'key' && hasPromptDraft.current) segment()
  }, [promptEdits, active, segmentOn, segment])

  // Segmenting on every prompt also reruns when the input channel changes,
  // and when objects change (a moved or deleted neighbour frees space), in
  // whichever tool. Not on just returning to the Click tool: nothing the
  // answer depends on changed, and it would undo hand edits to the draft.
  useEffect(() => {
    if (segmentOn === 'prompt' && !promptDragging) segment()
  }, [segmentOn, prompts, inputsKey, objectsRevision, promptDragging, segment])

  return {
    segment,
    busy,
    error,
    notice,
    canSegment: imageId !== null && hasPrompts(prompts),
  }
}
