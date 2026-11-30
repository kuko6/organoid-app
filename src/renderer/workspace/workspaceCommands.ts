import { TOOLS } from '../annotations/tools'
import type { AnnotationTool } from '../annotations/useAnnotationTools'
import { DIGIT_CODES, type Command, type KeyBinding } from '../lib/commands'
import type { StagePanel } from './panelToggles'

/**
 * Keys the UI shows beside its buttons and in tooltips, named once so the
 * labels and the keymap can't disagree. Enter also keeps an outline, and ⌘Y
 * also redoes; those extras live in the keymap below.
 */
export const KEYS = {
  thresholds: { code: 'KeyT' },
  measurements: { code: 'KeyM' },
  outlines: { code: 'KeyH' },
  outline: { code: 'KeyS' },
  keep: { code: 'KeyC' },
  finishOutline: { code: 'Enter' },
  delete: { code: 'Backspace' },
  doneAndNext: { code: 'KeyN' },
  undo: { code: 'KeyZ', mod: true },
  redo: { code: 'KeyZ', mod: true, shift: true },
  // Painting apps size their brush with [ and ]; here those step through images.
  brushSmaller: { code: 'BracketLeft', shift: true },
  brushLarger: { code: 'BracketRight', shift: true },
} satisfies Record<string, KeyBinding>

/** What the workspace's keyboard commands do. Actions returning false had nothing to do. */
export type WorkspaceActions = {
  previousImage: () => void
  nextImage: () => void
  fit: () => void
  toggleChannel: (index: number) => void
  soloChannel: (index: number) => void
  setTool: (tool: AnnotationTool) => void
  /** Only while the Brush tool is in use. */
  resizeBrush: (step: -1 | 1) => boolean
  segment: () => boolean
  commit: () => boolean
  doneAndNext: () => void
  toggleDone: () => void
  cancel: () => boolean
  removeLast: () => boolean
  finishOutline: () => boolean
  undo: () => boolean
  redo: () => boolean
  togglePanel: (panel: StagePanel) => void
  toggleOutlines: () => void
  exportAll: () => void
  focusImageFilter: () => void
  exportImage: () => void
}

/** The workspace keymap, as data (see commands.ts). */
export function workspaceCommands(actions: WorkspaceActions): Command[] {
  return [
    { id: 'image.previous', label: 'Previous image', keys: [{ code: 'BracketLeft' }], run: actions.previousImage },
    { id: 'image.next', label: 'Next image', keys: [{ code: 'BracketRight' }], run: actions.nextImage },
    { id: 'image.doneAndNext', label: 'Done & next unfinished', keys: [KEYS.doneAndNext], run: actions.doneAndNext },
    { id: 'image.toggleDone', label: 'Mark done / not done', keys: [{ code: 'KeyN', shift: true }], run: actions.toggleDone },
    { id: 'view.fit', label: 'Fit image', keys: [{ code: 'Digit0' }], run: actions.fit },
    ...DIGIT_CODES.flatMap((code, index): Command[] => [
      { id: `channel.toggle.${index + 1}`, label: `Toggle channel ${index + 1}`, keys: [{ code }], run: () => actions.toggleChannel(index) },
      { id: `channel.solo.${index + 1}`, label: `Only channel ${index + 1}`, keys: [{ code, shift: true }], run: () => actions.soloChannel(index) },
    ]),
    ...TOOLS.filter((tool) => !tool.unavailable).map(
      (tool): Command => ({ id: `tool.${tool.id}`, label: tool.label, keys: [tool.key], run: () => actions.setTool(tool.id) }),
    ),
    { id: 'brush.smaller', label: 'Smaller brush', keys: [KEYS.brushSmaller], run: () => actions.resizeBrush(-1) },
    { id: 'brush.larger', label: 'Larger brush', keys: [KEYS.brushLarger], run: () => actions.resizeBrush(1) },
    { id: 'edit.cancel', label: 'Cancel drawing, discard draft or deselect', keys: [{ code: 'Escape' }], run: actions.cancel },
    {
      id: 'edit.delete',
      label: 'Remove the last point or stroke, or delete the selection',
      keys: [KEYS.delete, { code: 'Delete' }],
      run: actions.removeLast,
    },
    { id: 'prompt.segment', label: 'Outline the object from the clicks', keys: [KEYS.outline], run: actions.segment },
    // Enter closes an outline being drawn; otherwise it falls through to commit.
    { id: 'drawing.finish', label: 'Close the outline being drawn', keys: [KEYS.finishOutline, { code: 'NumpadEnter' }], run: actions.finishOutline },
    {
      id: 'draft.commit',
      label: 'Keep the outline',
      keys: [KEYS.keep, { code: 'Enter' }, { code: 'NumpadEnter' }],
      run: actions.commit,
    },
    { id: 'edit.undo', label: 'Undo', keys: [KEYS.undo], run: actions.undo },
    {
      id: 'edit.redo',
      label: 'Redo',
      keys: [KEYS.redo, { code: 'KeyY', mod: true }],
      run: actions.redo,
    },
    {
      id: 'view.thresholds',
      label: 'Show or hide the thresholds',
      keys: [KEYS.thresholds],
      run: () => actions.togglePanel('thresholds'),
    },
    {
      id: 'view.measurements',
      label: "Show or hide this image's measurements",
      keys: [KEYS.measurements],
      run: () => actions.togglePanel('measurements'),
    },
    { id: 'view.outlines', label: 'Show or hide the outlines', keys: [KEYS.outlines], run: actions.toggleOutlines },
    { id: 'image.filter', label: 'Filter images', keys: [{ code: 'KeyF', mod: true }], run: actions.focusImageFilter },
    { id: 'export.project', label: 'Export annotations and measurements…', keys: [{ code: 'KeyE', mod: true }], run: actions.exportAll },
    {
      id: 'export.image',
      label: 'Export this image…',
      keys: [{ code: 'KeyE', mod: true, shift: true }],
      run: actions.exportImage,
    },
  ]
}
