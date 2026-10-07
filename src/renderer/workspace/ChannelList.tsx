import { IconChevronLeft, IconX } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { AUTO_CONTRAST_PERCENTILES } from '../../core/images/pixels'
import { DIGIT_CODES, keyLabel } from '../commands'
import type { ChannelPatch, ChannelView } from './channelDisplay'

/**
 * Channels, floating on the right edge of the image: one row per channel
 * with its shortcut. A click toggles the channel (Shift+number shows only
 * that one); the caret opens colour and contrast beside the list.
 */
export function ChannelList(props: {
  channels: ChannelView[]
  onToggle: (index: number) => void
  onChange: (label: string, patch: ChannelPatch) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const edited = props.channels.find((channel) => channel.label === editing) ?? null

  return (
    <div className="floating-panel channel-list" aria-label="Channels">
      {edited && (
        <ChannelEditor
          key={edited.label}
          channel={edited}
          onChange={(patch) => props.onChange(edited.label, patch)}
          onClose={() => setEditing(null)}
        />
      )}
      {props.channels.map((channel, index) => {
        // Number keys reach the first nine channels (commands.ts, workspaceCommands.ts).
        const code = DIGIT_CODES[index]
        const shortcut = code ? ` (${keyLabel({ code })}; ${keyLabel({ code, shift: true })} shows only this one)` : ''
        return (
          // Like the dock, rows don't keep focus after a click (see Dock.tsx).
          <div
            key={channel.label}
            className={`channel-row${channel.visible ? '' : ' hidden'}`}
            onMouseDown={(event) => event.preventDefault()}
          >
            <button
              type="button"
              className="dock-button channel-toggle"
              aria-pressed={channel.visible}
              title={`${channel.visible ? 'Hide' : 'Show'} ${channel.label}${shortcut}`}
              onClick={() => props.onToggle(index)}
            >
              <span className="swatch" style={{ background: channel.color }} />
              <span className="channel-label">{channel.label}</span>
              {code && <kbd>{keyLabel({ code })}</kbd>}
            </button>
            <button
              type="button"
              className={`dock-button channel-caret${editing === channel.label ? ' selected' : ''}`}
              aria-expanded={editing === channel.label}
              title={`Colour and contrast of ${channel.label}`}
              onClick={() => setEditing(editing === channel.label ? null : channel.label)}
            >
              <IconChevronLeft aria-hidden="true" size={13} stroke={1.8} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

const [AUTO_LOW, AUTO_HIGH] = AUTO_CONTRAST_PERCENTILES
const percent = (fraction: number) => `${Number((fraction * 100).toPrecision(3))}%`
const AUTO_TITLE =
  `Set the window from this image, clipping its darkest ${percent(AUTO_LOW)} ` +
  `and brightest ${percent(1 - AUTO_HIGH)}. Replaces the current window for every image.`

function ChannelEditor(props: {
  channel: ChannelView
  onChange: (patch: ChannelPatch) => void
  onClose: () => void
}) {
  const { channel } = props
  const [low, high] = channel.contrast
  const setWindow = (next: [number, number]) => {
    if (!(next[0] < next[1])) return false
    props.onChange({ contrast: next })
    return true
  }

  return (
    <div className="side-popover channel-editor" role="dialog" aria-label={`${channel.label} display`}>
      <header className="row">
        <strong>{channel.label}</strong>
        <span className="spacer" />
        <button type="button" className="icon" onClick={props.onClose} title="Close" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </header>
      <label className="row muted">
        Colour
        <input type="color" value={channel.color} onChange={(event) => props.onChange({ color: event.target.value })} />
      </label>
      <div className="contrast-fields">
        <label className="muted">
          Low
          <NumberField value={low} onCommit={(value) => setWindow([value, high])} />
        </label>
        <label className="muted">
          High
          <NumberField value={high} onCommit={(value) => setWindow([low, value])} />
        </label>
      </div>
      <div className="row">
        <button title={AUTO_TITLE} onClick={() => props.onChange({ contrast: channel.autoContrast })}>
          Auto
        </button>
        <button title="Show the whole range of the pixel type" onClick={() => props.onChange({ contrast: null })}>
          Full range
        </button>
      </div>
      <p className="muted">
        The window applies to every image. This image's pixels span {channel.range[0]}-{channel.range[1]}.
      </p>
    </div>
  )
}

/**
 * A number input that commits on Enter or blur. Typing passes through invalid
 * intermediate values (a high bound briefly below the low one), which a
 * controlled input would reject keystroke by keystroke.
 */
function NumberField(props: { value: number; onCommit: (value: number) => boolean }) {
  const [text, setText] = useState(String(props.value))
  useEffect(() => setText(String(props.value)), [props.value])

  const commit = () => {
    const value = Number(text)
    if (text.trim() === '' || !Number.isFinite(value) || !props.onCommit(value)) setText(String(props.value))
  }

  return (
    <input
      inputMode="decimal"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
      }}
    />
  )
}
