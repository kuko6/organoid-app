import { IconCheck, IconChevronUp } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'

export type ModelInputOption = { label: string; color: string }

/**
 * Dock control for which channel the segmentation model sees: one button per
 * model input ("On DAPI"), opening a menu of the image's channels above the
 * dock. Models with one input (SAM) don't show the slot name.
 */
export function ModelInputPicker(props: {
  inputs: { slot: string; label: string | undefined }[]
  options: ModelInputOption[]
  onChange: (slot: string, label: string) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const group = useRef<HTMLDivElement>(null)
  const named = props.inputs.length > 1

  // Clicking anywhere else or pressing Esc closes the menu.
  useEffect(() => {
    if (open === null) return
    const close = (event: PointerEvent) => {
      if (!group.current?.contains(event.target as Node)) setOpen(null)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(null)
    }
    document.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])

  return (
    <div className="dock-group" ref={group}>
      {props.inputs.map(({ slot, label }) => {
        const current = props.options.find((option) => option.label === label)
        return (
          <div key={slot} className="dock-group">
            {open === slot && (
              <div className="dock-popover dock-menu" role="menu" aria-label={`Channel for the model's ${slot} input`}>
                {props.options.map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    role="menuitemradio"
                    aria-checked={option.label === label}
                    className="dock-button"
                    onClick={() => {
                      props.onChange(slot, option.label)
                      setOpen(null)
                    }}
                  >
                    <span className="swatch" style={{ background: option.color }} />
                    <span className="channel-label">{option.label}</span>
                    {option.label === label && <IconCheck aria-hidden="true" size={14} stroke={1.8} />}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className={`dock-button${open === slot ? ' selected' : ''}`}
              aria-haspopup="menu"
              aria-expanded={open === slot}
              title={`The channel the segmentation model sees${named ? ` as "${slot}"` : ''}`}
              onClick={() => setOpen(open === slot ? null : slot)}
            >
              {current && <span className="swatch" style={{ background: current.color }} />}
              <span>
                {named ? `${slot}: ` : 'On '}
                {label ?? 'choose…'}
              </span>
              <IconChevronUp aria-hidden="true" size={13} stroke={1.8} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
