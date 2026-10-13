import type { AnnotationTool } from '../annotations/useAnnotationTools'
import type { DrawingTool } from '../annotations/useDrawing'
import type { KeyBinding } from '../lib/commands'
import { KEYS } from './workspaceCommands'

/** What the dock and the stage hint need to know about the open image's annotation state. */
export type DockSituation = {
  tool: AnnotationTool
  /** The image's annotations are loaded. */
  ready: boolean
  /** Auto-outline clicks (or a box) are placed. */
  hasClicks: boolean
  /** The model is working on an outline. */
  outlining: boolean
  /** The project outlines on every click, so there is nothing to press. */
  outlineOnClick: boolean
  /** An outline is waiting to be kept. */
  hasDraft: boolean
  /** Points of a freehand stroke or polygon in progress. */
  drawingPoints: number
  /** Kept objects on the image. */
  objects: number
}

/** The dock's actions after the tools. */
export type DockStep = 'outline' | 'keep' | 'done'

/**
 * The one step to suggest next, or none: Outline once clicks are placed,
 * Keep once an outline exists, Done once the image has objects and nothing
 * is in progress.
 */
export function suggestedStep(situation: DockSituation): DockStep | null {
  if (!situation.ready) return null
  if (situation.hasDraft) return 'keep'
  if (situation.drawingPoints > 0) return null
  if (situation.tool === 'prompt' && situation.hasClicks) {
    return situation.outlineOnClick || situation.outlining ? null : 'outline'
  }
  return situation.objects > 0 ? 'done' : null
}

/**
 * Outline is in the dock when the project waits for S; when it outlines on
 * every click there is nothing to press. It doesn't follow the tool, so the
 * dock keeps its width while switching tools.
 */
export function showsOutline(situation: DockSituation): boolean {
  return !situation.outlineOnClick
}

/** A piece of a hint: plain words, a mouse button or a key (both shown as keys). */
export type HintPart = string | { mouse: string } | { key: KeyBinding }

/**
 * One sentence on the stage saying what to do next, only for Auto-outline:
 * its clicks, key and keep are the steps people can't guess. The other tools
 * explain themselves in their tooltips. Null when there is nothing to say.
 */
export function stageHint(situation: DockSituation): HintPart[] | null {
  if (!situation.ready || situation.tool !== 'prompt') return null
  if (situation.hasDraft) return ['Press ', { key: KEYS.keep }, ' to keep the outline']
  if (situation.hasClicks && !situation.outlineOnClick) return ['Press ', { key: KEYS.outline }, ' to outline the object']
  return [{ mouse: 'Left click' }, ' to include, ', { mouse: 'Right click' }, ' to exclude']
}

/** The drawing tool the dock's draw button shows: the one in use, else the last one used. */
export function shownDrawingTool(tool: AnnotationTool, last: DrawingTool): DrawingTool {
  return tool === 'freehand' || tool === 'polygon' ? tool : last
}

/** Clicking the draw button: picks the drawing tool it shows, or switches to the other one when already drawing. */
export function drawButtonTool(tool: AnnotationTool, last: DrawingTool): DrawingTool {
  if (tool === 'freehand') return 'polygon'
  if (tool === 'polygon') return 'freehand'
  return last
}

/** Why a dock action can't run now, for its tooltip; null when it can. */
export function disabledReason(step: DockStep, situation: DockSituation): string | null {
  if (!situation.ready) return 'Wait for the outlines to load'
  switch (step) {
    case 'outline':
      if (situation.tool !== 'prompt') return 'Outline works with Auto-outline: press A and click the object'
      if (situation.outlining) return 'Outlining…'
      return situation.hasClicks ? null : 'Nothing to outline: click inside the object first'
    case 'keep':
      return situation.hasDraft ? null : 'Nothing to keep: outline an object first'
    case 'done':
      return null
  }
}
