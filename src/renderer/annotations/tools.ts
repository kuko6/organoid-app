import type { KeyBinding } from '../lib/commands'
import type { AnnotationTool } from './useAnnotationTools'

/** The annotation tools as data: the dock renders them, the keymap binds them. */
export type ToolDefinition = {
  id: AnnotationTool
  label: string
  key: KeyBinding
  hint: string
  /** Why the tool can't be used yet, if it can't. */
  unavailable?: string
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'edit',
    label: 'Select',
    key: { code: 'KeyV' },
    hint: 'Select and edit outlines: drag inside to move, drag a vertex to reshape, click an edge to add a vertex, Option-click a vertex to delete it',
  },
  {
    id: 'prompt',
    label: 'Auto-outline',
    key: { code: 'KeyA' },
    hint: 'The segmentation model outlines the object: click inside it, Shift-click or right-click outside it, Shift-drag a box, then S. Drag a click to move it, click it to flip it, Option-click to delete it',
  },
  {
    id: 'freehand',
    label: 'Freehand',
    key: { code: 'KeyF' },
    hint: 'Draw around the object and let go where you started. Let go anywhere else to pause: hold Space to pan, then draw on. Enter or a double-click closes the outline, C closes and keeps it, Backspace takes back the last stroke',
  },
  {
    id: 'polygon',
    label: 'Polygon',
    key: { code: 'KeyP' },
    hint: 'Click to place points; double-click, Enter or the first point finishes',
  },
  {
    id: 'brush',
    label: 'Brush',
    key: { code: 'KeyB' },
    hint: 'Reshape an outline: drag from inside it to push its edge out, from outside to push it in. Its size is beside the button (⇧[ and ⇧]); hold Space to pan',
  },
]
