import { useMemo } from 'react'
import { groupFiles, type GroupingResult } from '../../core/grouping/groupFiles'
import type { Settings } from '../../core/settings/schema'
import { errorText } from '../lib/coreClient'

export type Grouping = { result: GroupingResult } | { error: string }

/** The files grouped with draft settings, which may be mid-edit (a half-typed regex), so grouping can fail. */
export function useGrouping(paths: readonly string[], settings: Settings): Grouping {
  return useMemo(() => {
    try {
      return { result: groupFiles(paths, settings) }
    } catch (cause) {
      return { error: errorText(cause) }
    }
  }, [paths, settings])
}
