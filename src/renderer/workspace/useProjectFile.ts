import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ProjectPatch } from '../../core/protocol'
import { callCore } from '../lib/coreClient'
import { SAVE_RETRY_MS, SaveQueue } from '../lib/saveQueue'

/** Rapid edits (contrast typing, toggling channels) are saved together. */
const SAVE_DELAY_MS = 400

/** A part of project.json the workspace changes; each is saved whole. */
export type ProjectPart = keyof ProjectPatch

type PatchInput = ProjectPatch | ((file: ProjectFile) => ProjectPatch)

/**
 * The open project's file, updated optimistically. Patches apply locally at
 * once and their parts are saved through the core shortly after; a part
 * whose save fails is tried again until it works (SaveQueue) and listed in
 * `unsaved` with the reason. Leaving the workspace or closing the window
 * saves anything still pending.
 */
export function useProjectFile(projectDir: string, initial: ProjectFile) {
  const [file, setFile] = useState(initial)
  const [unsaved, setUnsaved] = useState<ReadonlyMap<ProjectPart, string>>(() => new Map())
  // The latest file, readable synchronously so back-to-back patches (two key
  // presses before a re-render) build on each other, and a save sends the
  // part as it is by then.
  const latest = useRef(initial)

  const saves = useMemo(
    () =>
      new SaveQueue<ProjectPart>(
        (part) => callCore('updateProject', { projectDir, patch: { [part]: latest.current[part] } }),
        setUnsaved,
        { delay: SAVE_DELAY_MS, retryDelay: SAVE_RETRY_MS },
      ),
    [projectDir],
  )

  const update = useCallback(
    (input: PatchInput) => {
      const patch = typeof input === 'function' ? input(latest.current) : input
      latest.current = { ...latest.current, ...patch }
      setFile(latest.current)
      for (const part of Object.keys(patch) as ProjectPart[]) saves.changed(part)
    },
    [saves],
  )

  useEffect(() => {
    // Closing the window or quitting unmounts nothing, so the delay would
    // drop the last edits. Electron runs beforeunload handlers on both (and
    // on a reload); the handler returns nothing, as a value cancels the close.
    const flush = () => saves.flush()
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      saves.close()
    }
  }, [saves])

  return { file, update, unsaved }
}
