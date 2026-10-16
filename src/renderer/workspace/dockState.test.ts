import { describe, expect, it } from 'vitest'
import {
  disabledReason,
  drawButtonTool,
  shownDrawingTool,
  showsOutline,
  stageHint,
  suggestedStep,
  type DockSituation,
} from './dockState'
import { KEYS } from './workspaceCommands'

const idle: DockSituation = {
  tool: 'prompt',
  ready: true,
  hasClicks: false,
  outlining: false,
  outlineOnClick: false,
  hasDraft: false,
  drawingPoints: 0,
  objects: 0,
}

describe('suggestedStep', () => {
  it('walks Auto-outline from clicks to an outline to the next image', () => {
    expect(suggestedStep(idle)).toBeNull()
    expect(suggestedStep({ ...idle, hasClicks: true })).toBe('outline')
    expect(suggestedStep({ ...idle, hasClicks: true, hasDraft: true })).toBe('keep')
    expect(suggestedStep({ ...idle, objects: 2 })).toBe('done')
  })

  it('suggests nothing while the model works or outlines on every click', () => {
    expect(suggestedStep({ ...idle, hasClicks: true, outlining: true })).toBeNull()
    expect(suggestedStep({ ...idle, hasClicks: true, outlineOnClick: true, objects: 3 })).toBeNull()
  })

  it('waits for a drawing in progress, and for the annotations to load', () => {
    expect(suggestedStep({ ...idle, tool: 'polygon', drawingPoints: 2, objects: 1 })).toBeNull()
    expect(suggestedStep({ ...idle, ready: false, hasDraft: true })).toBeNull()
  })

  it('suggests one step at a time: an outline to keep before Done', () => {
    expect(suggestedStep({ ...idle, tool: 'freehand', hasDraft: true, objects: 4 })).toBe('keep')
  })
})

describe('showsOutline', () => {
  it('shows Outline whenever the project waits for S, whatever the tool', () => {
    expect(showsOutline(idle)).toBe(true)
    expect(showsOutline({ ...idle, tool: 'freehand' })).toBe(true)
    expect(showsOutline({ ...idle, outlineOnClick: true })).toBe(false)
  })
})

describe('stageHint', () => {
  it('follows Auto-outline step by step', () => {
    expect(stageHint(idle)).toEqual([{ mouse: 'Left click' }, ' to include, ', { mouse: 'Right click' }, ' to exclude'])
    expect(stageHint({ ...idle, hasClicks: true })).toEqual(['Press ', { key: KEYS.outline }, ' to outline the object'])
    expect(stageHint({ ...idle, hasClicks: true, hasDraft: true })).toEqual(['Press ', { key: KEYS.keep }, ' to keep the outline'])
  })

  it('has no key to press when the project outlines on every click', () => {
    expect(stageHint({ ...idle, hasClicks: true, outlineOnClick: true })?.[0]).toEqual({ mouse: 'Left click' })
  })

  it('stays quiet for the other tools, even with an outline to keep', () => {
    expect(stageHint({ ...idle, tool: 'freehand' })).toBeNull()
    expect(stageHint({ ...idle, tool: 'polygon', hasDraft: true })).toBeNull()
    expect(stageHint({ ...idle, tool: 'edit', objects: 1 })).toBeNull()
  })
})

describe('the draw button', () => {
  it('shows the drawing tool in use, else the last one', () => {
    expect(shownDrawingTool('polygon', 'freehand')).toBe('polygon')
    expect(shownDrawingTool('edit', 'polygon')).toBe('polygon')
  })

  it('picks the shown tool, or switches when already drawing', () => {
    expect(drawButtonTool('edit', 'polygon')).toBe('polygon')
    expect(drawButtonTool('freehand', 'freehand')).toBe('polygon')
    expect(drawButtonTool('polygon', 'polygon')).toBe('freehand')
  })
})

describe('disabledReason', () => {
  it('explains why Outline and Keep are unavailable', () => {
    expect(disabledReason('outline', { ...idle, tool: 'freehand' })).toMatch(/Auto-outline/)
    expect(disabledReason('outline', idle)).toMatch(/click inside the object/)
    expect(disabledReason('outline', { ...idle, hasClicks: true })).toBeNull()
    expect(disabledReason('keep', idle)).toMatch(/Nothing to keep/)
    expect(disabledReason('keep', { ...idle, hasDraft: true })).toBeNull()
  })

  it('holds everything while the outlines load', () => {
    expect(disabledReason('done', { ...idle, ready: false })).not.toBeNull()
    expect(disabledReason('done', idle)).toBeNull()
  })
})
