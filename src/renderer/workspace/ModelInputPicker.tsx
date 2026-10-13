import { IconChevronUp } from '@tabler/icons-react'
import { useRef, useState } from 'react'
import { useDismiss } from '../lib/useDismiss'
import { DockMenu } from './DockMenu'

export type ModelInputOption = { label: string; color: string }

/**
 * The channel Auto-outline looks at, inside its dock button: one button per
 * model input (the channel's swatch and name) opening a menu of the image's
 * channels above the dock. Models with one input (SAM) don't show the slot name.
 */
export function ModelInputPicker(props: {
  inputs: { slot: string; label: string | undefined }[]
  options: ModelInputOption[]
  onChange: (slot: string, label: string) => void
}) {
  return props.inputs.map(({ slot, label }) => (
    <SlotPicker key={slot} slot={slot} named={props.inputs.length > 1} label={label} {...props} />
  ))
}

function SlotPicker(props: {
  slot: string
  named: boolean
  label: string | undefined
  options: ModelInputOption[]
  onChange: (slot: string, label: string) => void
}) {
  const { slot, label } = props
  const [open, setOpen] = useState(false)
  const group = useRef<HTMLSpanElement>(null)
  useDismiss(open, group, () => setOpen(false))
  const current = props.options.find((option) => option.label === label)

  return (
    <span className="dock-group" ref={group}>
      <span className="dock-split-separator" aria-hidden="true" />
      {open && (
        <DockMenu
          label={props.named ? `Channel for the model's ${slot} input` : 'Channel Auto-outline looks at'}
          items={props.options.map((option) => ({
            id: option.label,
            label: option.label,
            checked: option.label === label,
            lead: <span className="swatch square" style={{ background: option.color }} />,
            onSelect: () => {
              props.onChange(slot, option.label)
              setOpen(false)
            },
          }))}
        />
      )}
      <button
        type="button"
        className="dock-button dock-channel"
        aria-haspopup="menu"
        aria-expanded={open}
        title={`The channel Auto-outline looks at${props.named ? ` as "${slot}"` : ''} (the segmentation model's input)`}
        onClick={() => setOpen(!open)}
      >
        {current && <span className="swatch square" style={{ background: current.color }} />}
        <span>
          {props.named && `${slot}: `}
          {label ?? 'Choose…'}
        </span>
        <IconChevronUp aria-hidden="true" size={14} stroke={1.8} />
      </button>
    </span>
  )
}
