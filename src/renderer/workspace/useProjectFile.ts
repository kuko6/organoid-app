import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ProjectPatch } from '../../core/protocol'
import { callCore, errorText } from '../lib/coreClient'

/** Rapid edits (contrast typing, toggling channels) are saved together. */
const SAVE_DELAY_MS = 400

type PatchInput = ProjectPatch | ((file: ProjectFile) => ProjectPatch)

/**
 * The open project's file, updated optimistically. Patches apply locally at
 * once and are saved through the core shortly after; leaving the workspace
 * saves anything still pending.
 */
export function useProjectFile(projectDir: string, initial: ProjectFile) {
  const [file, setFile] = useState(initial)
  const [saveError, setSaveError] = useState<string | null>(null)
  // The latest file, readable synchronously so back-to-back patches (two key
  // presses before a re-render) build on each other.
  const latest = useRef(initial)
  const pending = useRef<ProjectPatch>({})
  const timer = useRef<number | null>(null)

  const flush = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    const patch = pending.current
    if (Object.keys(patch).length === 0) return
    pending.current = {}
    callCore('updateProject', { projectDir, patch }).then(
      () => setSaveError(null),
      (cause: unknown) => setSaveError(errorText(cause)),
    )
  }, [projectDir])

  const update = useCallback(
    (input: PatchInput) => {
      const patch = typeof input === 'function' ? input(latest.current) : input
      latest.current = { ...latest.current, ...patch }
      setFile(latest.current)
      pending.current = { ...pending.current, ...patch }
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS)
    },
    [flush],
  )

  useEffect(() => flush, [flush])

  return { file, update, saveError }
}
