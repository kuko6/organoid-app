import { IconChevronUp } from '@tabler/icons-react'
import { useState } from 'react'
import { BRUSH_SIZES, type BrushSize } from '../annotations/brushSize'
import { keyLabel } from '../lib/commands'
import { Menu } from '../lib/Menu'
import { useMenuButton } from '../lib/useMenuButton'
import { KEYS } from './workspaceCommands'

/** The rings standing for the sizes in the dock and its menu, from the finest to the broadest (CSS px). */
const RING_PX = { min: 5, max: 16 }

/**
 * The Brush tool's size, inside its dock button as Auto-outline's channel is:
 * the size's ring and width, opening a menu of the sizes above the dock.
 */
export function BrushSizePicker(props: { size: BrushSize; onChange: (size: BrushSize) => void }) {
  const [open, setOpen] = useState(false)
  const { group, close, buttonProps } = useMenuButton<HTMLSpanElement>(open, setOpen)
  const keys = `${keyLabel(KEYS.brushSmaller)} smaller, ${keyLabel(KEYS.brushLarger)} larger`

  return (
    <span className="dock-group" ref={group}>
      <span className="dock-split-separator" aria-hidden="true" />
      {open && (
        <Menu
          className="dock-popover"
          onClose={close}
          label="Brush size"
          items={BRUSH_SIZES.map((size) => ({
            id: String(size),
            label: `${size} px`,
            checked: size === props.size,
            lead: <BrushRing size={size} />,
            onSelect: () => {
              close()
              props.onChange(size)
            },
          }))}
        />
      )}
      <button
        type="button"
        className="dock-button dock-brush-size"
        title={`Brush size, its width on the image (${keys})`}
        {...buttonProps}
      >
        <BrushRing size={props.size} />
        <span>{props.size} px</span>
        <IconChevronUp aria-hidden="true" size={14} stroke={1.8} />
      </button>
    </span>
  )
}

function BrushRing(props: { size: BrushSize }) {
  const finest = BRUSH_SIZES[0]
  const broadest = BRUSH_SIZES[BRUSH_SIZES.length - 1]
  // The sizes double at each step, so evenly spaced rings follow their logarithm.
  const share = Math.log(props.size / finest) / Math.log(broadest / finest)
  const px = RING_PX.min + (RING_PX.max - RING_PX.min) * share
  return (
    <span className="swatch brush-size" aria-hidden="true">
      <span style={{ width: px, height: px }} />
    </span>
  )
}
