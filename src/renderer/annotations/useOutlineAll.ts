import { useEffect, useMemo, useRef, useState } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import type { SegmentationInputs } from '../../core/protocol'
import { callCore } from '../lib/coreClient'
import type { Statuses } from '../workspace/imageGroups'
import type { AnnotationSessions } from './annotationSessions'
import { OutlineAllRun, outlineTargets, type OutlineAllProgress } from './outlineAll'

export type OutlineAll = {
  /** False when the project can't outline (no data folder, no channel chosen for it). */
  available: boolean
  /** Images a run would go through now: not done, no objects. */
  remaining: number
  /** The current or last run; null before the first. */
  progress: OutlineAllProgress | null
  /** Stop was pressed and the image being outlined hasn't come back yet. */
  stopping: boolean
  start(): void
  stop(): void
}

/**
 * Outline all images for the open project: a run (outlineAll.ts) over the
 * images in rail order that aren't marked done and have no objects, with
 * results added through the project's annotation sessions, so they save,
 * count in the rail and undo like any outline. The model sees Outline all
 * images' own channels (settings.segmentation.find.inputs) as they are at each
 * request, never the ones the dock picks for Auto-outline. Leaving the
 * workspace stops the run.
 */
export function useOutlineAll(args: {
  projectDir: string
  sessions: AnnotationSessions
  /** The images in rail order. */
  images: readonly GroupedImage[]
  statuses: Statuses
  /** Committed objects per image name. */
  counts: Readonly<Record<string, number>>
  className: string
  /** Outline all images' channels: settings.segmentation.find.inputs. */
  inputs: SegmentationInputs
  available: boolean
}): OutlineAll {
  const [progress, setProgress] = useState<OutlineAllProgress | null>(null)
  const [stopping, setStopping] = useState(false)
  const run = useRef<OutlineAllRun | null>(null)
  const inputs = useRef(args.inputs)
  inputs.current = args.inputs

  // Unmounting stops the run before its next answer, so nothing lands in sessions being closed.
  useEffect(() => () => run.current?.stop(), [])

  const start = () => {
    if (run.current || !args.available) return
    const { projectDir, sessions } = args
    const current = new OutlineAllRun(
      outlineTargets(args.images, args.statuses, args.counts),
      {
        open: (imageId) => sessions.open(imageId),
        find: async (imageId) =>
          (await callCore('findObjects', { projectDir, imageId, inputs: inputs.current, objects: [] })).objects,
      },
      args.className,
      setProgress,
    )
    run.current = current
    void current.run().finally(() => {
      if (run.current !== current) return
      run.current = null
      setStopping(false)
    })
  }

  const stop = () => {
    if (!run.current) return
    run.current.stop()
    setStopping(true)
  }

  const remaining = useMemo(
    () => outlineTargets(args.images, args.statuses, args.counts).length,
    [args.images, args.statuses, args.counts],
  )
  return { available: args.available, remaining, progress, stopping, start, stop }
}
