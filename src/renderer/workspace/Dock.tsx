import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBrush,
  IconCheck,
  IconChevronUp,
  IconChevronsRight,
  IconClick,
  IconPointer2,
  IconPolygon,
  IconSketching,
  IconWand,
  type IconProps,
} from '@tabler/icons-react'
import { useState, type ComponentType } from 'react'
import type { BrushSize } from '../annotations/brushSize'
import { TOOLS, type ToolDefinition } from '../annotations/tools'
import type { AnnotationTool } from '../annotations/useAnnotationTools'
import type { DrawingTool } from '../annotations/useDrawing'
import { keyLabel, type KeyBinding } from '../lib/commands'
import { Kbd } from '../lib/Kbd'
import { Menu } from '../lib/Menu'
import { useMenuButton } from '../lib/useMenuButton'
import {
  disabledReason,
  drawButtonTool,
  shownDrawingTool,
  showsOutline,
  suggestedStep,
  type DockSituation,
  type DockStep,
} from './dockState'
import { BrushSizePicker } from './BrushSizePicker'
import { ModelInputPicker, type ModelInputOption } from './ModelInputPicker'
import { KEYS } from './workspaceCommands'

type Icon = ComponentType<IconProps>

const TOOL_ICONS: Record<AnnotationTool, Icon> = {
  edit: IconPointer2,
  prompt: IconClick,
  freehand: IconSketching,
  polygon: IconPolygon,
  brush: IconBrush,
}

const tool = (id: AnnotationTool): ToolDefinition => TOOLS.find((each) => each.id === id)!

function DockIcon({ icon: Icon }: { icon: Icon }) {
  return <Icon aria-hidden="true" size={19} stroke={1.6} />
}

/**
 * The tool bar floating at the bottom of the image: Select, Auto-outline
 * (with the channel it looks at), the drawing tool, the Brush that corrects
 * what they made (with its size), then Outline and Keep,
 * then Done with undo and redo above it. One action at a time is marked as
 * the suggested next step.
 */
export function Dock(props: {
  tool: AnnotationTool
  onToolChange: (tool: AnnotationTool) => void
  situation: DockSituation
  onOutline: () => void
  onKeep: () => void
  onDoneAndNext: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** Which channel feeds each model input, and the channels to choose from. */
  modelInputs: {
    inputs: { slot: string; label: string | undefined }[]
    options: ModelInputOption[]
    onChange: (slot: string, label: string) => void
  }
  brushSize: BrushSize
  onBrushSizeChange: (size: BrushSize) => void
}) {
  const { situation } = props
  const next = suggestedStep(situation)
  const autoOutline = props.tool === 'prompt'
  const brushing = props.tool === 'brush'

  const action = (step: DockStep, icon: Icon, label: string, binding: KeyBinding, title: string, onClick: () => void) => {
    const reason = disabledReason(step, situation)
    return (
      <DockButton
        icon={icon}
        label={label}
        binding={binding}
        className={next === step ? 'next' : undefined}
        disabled={reason !== null}
        title={`${reason ?? title} (${keyLabel(binding)})`}
        onClick={onClick}
      />
    )
  }

  return (
    // Clicking a dock button must not leave keyboard focus on it: Enter and
    // Space would then press it again instead of reaching the shortcuts.
    <nav className="dock" aria-label="Tools" onMouseDown={(event) => event.preventDefault()}>
      <ToolButton tool={tool('edit')} current={props.tool} ready={situation.ready} onSelect={props.onToolChange} />
      <span className={`dock-split${autoOutline ? ' active' : ''}`}>
        <ToolButton tool={tool('prompt')} current={props.tool} ready={situation.ready} onSelect={props.onToolChange} />
        {autoOutline && <ModelInputPicker {...props.modelInputs} />}
      </span>
      <DrawButton current={props.tool} ready={situation.ready} onSelect={props.onToolChange} />
      <span className={`dock-split${brushing ? ' active' : ''}`}>
        <ToolButton tool={tool('brush')} current={props.tool} ready={situation.ready} onSelect={props.onToolChange} />
        {brushing && <BrushSizePicker size={props.brushSize} onChange={props.onBrushSizeChange} />}
      </span>

      <span className="dock-separator" aria-hidden="true" />
      {showsOutline(situation) &&
        action('outline', IconWand, 'Outline', KEYS.outline, 'Outline the object from your clicks', props.onOutline)}
      {action('keep', IconCheck, 'Keep', KEYS.keep, 'Keep the outline; ↵ works too', props.onKeep)}

      <span className="dock-separator" aria-hidden="true" />
      <span className="dock-anchor">
        <span className="dock-over" role="group" aria-label="Undo and redo">
          <button
            type="button"
            className="dock-button"
            aria-label="Undo"
            disabled={!props.canUndo}
            title={`${props.canUndo ? 'Undo' : 'Nothing to undo'} (${keyLabel(KEYS.undo)})`}
            onClick={props.onUndo}
          >
            <DockIcon icon={IconArrowBackUp} />
          </button>
          <span className="dock-over-separator" aria-hidden="true" />
          <button
            type="button"
            className="dock-button"
            aria-label="Redo"
            disabled={!props.canRedo}
            title={`${props.canRedo ? 'Redo' : 'Nothing to redo'} (${keyLabel(KEYS.redo)})`}
            onClick={props.onRedo}
          >
            <DockIcon icon={IconArrowForwardUp} />
          </button>
        </span>
        {action(
          'done',
          IconChevronsRight,
          'Done',
          KEYS.doneAndNext,
          'Mark this image done and open the next unfinished one; an outline not yet kept is kept first',
          props.onDoneAndNext,
        )}
      </span>
    </nav>
  )
}

function DockButton(props: {
  icon: Icon
  label: string
  binding: KeyBinding
  className?: string
  selected?: boolean
  disabled: boolean
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={['dock-button', props.selected && 'selected', props.className].filter(Boolean).join(' ')}
      aria-pressed={props.selected}
      disabled={props.disabled}
      title={props.title}
      onClick={props.onClick}
    >
      <DockIcon icon={props.icon} />
      <span>{props.label}</span>
      <Kbd binding={props.binding} />
    </button>
  )
}

function ToolButton(props: {
  tool: ToolDefinition
  current: AnnotationTool
  ready: boolean
  onSelect: (tool: AnnotationTool) => void
}) {
  const { tool } = props
  return (
    <DockButton
      icon={TOOL_ICONS[tool.id]}
      label={tool.label}
      binding={tool.key}
      selected={props.current === tool.id}
      disabled={!props.ready || tool.unavailable !== undefined}
      title={tool.unavailable ?? `${tool.label}: ${tool.hint} (${keyLabel(tool.key)})`}
      onClick={() => props.onSelect(tool.id)}
    />
  )
}

/**
 * Freehand and Polygon share one button showing the drawing tool in use (or
 * the last one used). Clicking it picks that tool, or switches to the other
 * while drawing; its chevron opens a menu of both. F and P pick directly.
 */
function DrawButton(props: { current: AnnotationTool; ready: boolean; onSelect: (tool: AnnotationTool) => void }) {
  const [last, setLast] = useState<DrawingTool>('freehand')
  // Remember the drawing tool however it was picked (button, menu or key).
  if ((props.current === 'freehand' || props.current === 'polygon') && props.current !== last) setLast(props.current)
  const [open, setOpen] = useState(false)
  const { group, close, buttonProps } = useMenuButton<HTMLSpanElement>(open, setOpen)

  const shown = tool(shownDrawingTool(props.current, last))
  const target = tool(drawButtonTool(props.current, last))
  const drawing = props.current === shown.id
  const both = (['freehand', 'polygon'] as const).map(tool)

  return (
    // One highlighted shape with its chevron, like Auto-outline and its channel.
    <span className={`dock-group dock-split${drawing ? ' active' : ''}`} ref={group}>
      {open && (
        <Menu
          label="Drawing tool"
          className="dock-popover"
          onClose={close}
          items={both.map((each) => ({
            id: each.id,
            label: each.label,
            checked: props.current === each.id,
            lead: <DockIcon icon={TOOL_ICONS[each.id]} />,
            binding: each.key,
            onSelect: () => {
              close()
              props.onSelect(each.id)
            },
          }))}
        />
      )}
      <DockButton
        icon={TOOL_ICONS[shown.id]}
        label={shown.label}
        binding={shown.key}
        selected={drawing}
        disabled={!props.ready}
        title={
          drawing
            ? `Switch to ${target.label} (${keyLabel(target.key)})`
            : `${shown.label}: ${shown.hint} (${keyLabel(shown.key)})`
        }
        onClick={() => props.onSelect(target.id)}
      />
      <button
        type="button"
        className="dock-button dock-chevron"
        aria-label="Drawing tools"
        disabled={!props.ready}
        title={both.map((each) => `${each.label} (${keyLabel(each.key)})`).join(' or ')}
        {...buttonProps}
      >
        <IconChevronUp aria-hidden="true" size={14} stroke={1.8} />
      </button>
    </span>
  )
}
