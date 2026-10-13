import { useCallback, useEffect, useRef, useState } from 'react'
import type { AnnotationObject, Point } from '../../core/annotations/types'
import type { SegmentationInputs } from '../../core/protocol'
import { hasPrompts, type Prompts } from '../../core/segmentation/prompts'
import { callCore, errorText } from '../lib/coreClient'

/**
 * Asks the core's model for an outline from the Click tool's prompts: on `S`
 * (`segment()`), or on every prompt change when the project segments on
 * prompt. While the tool is in use, the open image and the next one are
 * encoded in the background so answers come quickly.
 *
 * An answer is shown only if the prompts and input channels are still the
 * ones it was asked for: Esc, another click or a channel switch while it
 * runs makes it stale.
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
  onResult: (points: Point[], prompts: Prompts) => void
}) {
  const { projectDir, imageId, nextImageId, active, prompts, segmentOn, objectsRevision } = args
  const [running, setRunning] = useState(0)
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

  const segment = useCallback((): boolean => {
    const asked = latestPrompts.current
    const askedInputs = latestInputs.current
    if (!imageId || !hasPrompts(asked)) return false
    const current = () => latestPrompts.current === asked && latestInputs.current === askedInputs
    setRunning((count) => count + 1)
    const objects = latestObjects.current.map((object) => object.points)
    callCore('segment', { projectDir, imageId, inputs: JSON.parse(askedInputs), prompts: asked, objects })
      .then(
        (result) => {
          if (!current()) return
          onResult.current(result.points, asked)
          const ignored = result.ignoredPoints
          setNotice(
            ignored > 0
              ? `The closest outline misses ${ignored} of your clicks: move or remove ${ignored === 1 ? 'it' : 'them'} and press S again.`
              : null,
          )
        },
        (cause: unknown) => {
          if (current()) setError(errorText(cause))
        },
      )
      .finally(() => setRunning((count) => count - 1))
    return true
  }, [imageId, projectDir])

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
    if (segmentOn === 'prompt') segment()
  }, [segmentOn, prompts, inputsKey, objectsRevision, segment])

  return {
    segment,
    busy: running > 0,
    error,
    notice,
    canSegment: imageId !== null && hasPrompts(prompts),
  }
}
