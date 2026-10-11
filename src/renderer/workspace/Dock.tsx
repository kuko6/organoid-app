import {
  IconCheck,
  IconCircleDashedX,
  IconCircleDashedCheck,
  IconClick,
  IconPlayerTrackNext,
  IconPointer2,
  IconPolygon,
  IconSketching,
  IconWand,
  type IconProps,
} from '@tabler/icons-react'
import type { ComponentType } from 'react'
import { TOOLS } from '../annotations/tools'
import type { AnnotationTool } from '../annotations/useAnnotationTools'
import { keyLabel } from '../commands'
import { ModelInputPicker, type ModelInputOption } from './ModelInputPicker'

type Icon = ComponentType<IconProps>

const TOOL_ICONS: Record<AnnotationTool, Icon> = {
  edit: IconPointer2,
  prompt: IconClick,
  freehand: IconSketching,
  polygon: IconPolygon,
}

function DockIcon({ icon: Icon }: { icon: Icon }) {
  return <Icon aria-hidden="true" size={19} stroke={1.6} />
}

/**
 * The floating bar at the bottom of the image, styled after the WSI viewer's
 * annotation toolbar: tools, then the workflow actions.
 */
export function Dock(props: {
  tool: AnnotationTool
  onToolChange: (tool: AnnotationTool) => void
  /** False while the image's annotations load (or failed to). */
  annotationsReady: boolean
  hasDraft: boolean
  onCommit: () => void
  /** Whether the selected object is measured; null without a selection. */
  selectionMeasured: boolean | null
  /** False when the settings have no unmeasured class. */
  canExclude: boolean
  onToggleExcluded: () => void
  onDoneAndNext: () => void
  /** Present while the Click tool is selected. */
  segmentation: {
    canSegment: boolean
    onSegment: () => void
    /** Which channel feeds each model input, and the channels to choose from. */
    inputs: { slot: string; label: string | undefined }[]
    options: ModelInputOption[]
    onInputChange: (slot: string, label: string) => void
  } | null
}) {
  return (
    // Clicking a dock button must not leave keyboard focus on it: Enter and
    // Space would then press it again instead of reaching the shortcuts.
    <nav className="dock" aria-label="Tools" onMouseDown={(event) => event.preventDefault()}>
      {TOOLS.map((tool) => {
        const disabled = !props.annotationsReady || tool.unavailable !== undefined
        const title = tool.unavailable ?? `${tool.label} (${keyLabel(tool.key)}): ${tool.hint}`
        return (
          <button
            key={tool.id}
            type="button"
            className={`dock-button${props.tool === tool.id ? ' selected' : ''}`}
            aria-pressed={props.tool === tool.id}
            disabled={disabled}
            title={title}
            onClick={() => props.onToolChange(tool.id)}
          >
            <DockIcon icon={TOOL_ICONS[tool.id]} />
            <span>{tool.label}</span>
          </button>
        )
      })}

      <div className="dock-separator" aria-hidden="true" />
      {props.segmentation && (
        <>
        <ModelInputPicker
          inputs={props.segmentation.inputs}
          options={props.segmentation.options}
          onChange={props.segmentation.onInputChange}
        />
      <div className="dock-separator" aria-hidden="true" />
      </>
      )}
      {props.segmentation && (
        <button
          type="button"
          className="dock-button"
          disabled={!props.segmentation.canSegment}
          title="Outline the object from the prompts (S)"
          onClick={props.segmentation.onSegment}
        >
          <DockIcon icon={IconWand} />
          <span>Segment</span>
        </button>
      )}
      <button
        type="button"
        className="dock-button"
        disabled={!props.hasDraft}
        title={props.hasDraft ? 'Commit the draft (C or ↵)' : 'Nothing to commit: draw an outline first'}
        onClick={props.onCommit}
      >
        <DockIcon icon={IconCheck} />
        <span>Commit</span>
      </button>
      {props.canExclude && (
        <button
          type="button"
          className="dock-button"
          disabled={props.selectionMeasured === null}
          title={
            props.selectionMeasured === null
              ? 'Select an object to leave it out of the measurements'
              : props.selectionMeasured
                ? 'Keep the outline but leave it out of the measurements and the export (X)'
                : 'Measure this object again (X)'
          }
          onClick={props.onToggleExcluded}
        >
          <DockIcon icon={props.selectionMeasured === false ? IconCircleDashedCheck : IconCircleDashedX} />
          <span>{props.selectionMeasured === false ? 'Include' : 'Exclude'}</span>
        </button>
      )}
      <div className="dock-separator" aria-hidden="true" />
      <button
        type="button"
        className="dock-button"
        disabled={!props.annotationsReady}
        title="Mark this image done and open the next unfinished one (N); an open draft is committed first"
        onClick={props.onDoneAndNext}
      >
        <DockIcon icon={IconPlayerTrackNext} />
        <span>Done</span>
      </button>
    </nav>
  )
}
