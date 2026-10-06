import { useEffect, useState } from 'react'
import { AUTO_CONTRAST_PERCENTILES } from '../../core/images/pixels'
import type { ChannelPatch, ChannelView } from './channelDisplay'

/**
 * Channel pills over the bottom of the image. A click toggles the channel
 * (keys 1-9; Shift solos); the caret opens its colour and contrast editor.
 */
export function ChannelBar(props: {
  channels: ChannelView[]
  onToggle: (index: number) => void
  onChange: (label: string, patch: ChannelPatch) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const edited = props.channels.find((channel) => channel.label === editing) ?? null

  return (
    <div className="channel-bar">
      {edited && (
        <ChannelEditor
          key={edited.label}
          channel={edited}
          onChange={(patch) => props.onChange(edited.label, patch)}
          onClose={() => setEditing(null)}
        />
      )}
      <div className="channel-pills">
        {props.channels.map((channel, index) => (
          <div key={channel.label} className={`channel-pill${channel.visible ? '' : ' hidden'}`}>
            <button
              className="channel-toggle"
              title={`${channel.visible ? 'Hide' : 'Show'} ${channel.label}`}
              onClick={() => props.onToggle(index)}
            >
              <span className="swatch" style={{ background: channel.color }} />
              {channel.label}
              {index < 9 && <kbd>{index + 1}</kbd>}
            </button>
            <button
              className={`channel-edit${editing === channel.label ? ' active' : ''}`}
              title={`Colour and contrast of ${channel.label}`}
              onClick={() => setEditing(editing === channel.label ? null : channel.label)}
            >
              ▾
            </button>
          </div>
        ))}
      </div>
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
    <div className="channel-editor">
      <header className="row">
        <strong>{channel.label}</strong>
        <span className="spacer" />
        <button className="icon" onClick={props.onClose} title="Close">
          ×
        </button>
      </header>
      <label className="row">
        Colour
        <input type="color" value={channel.color} onChange={(event) => props.onChange({ color: event.target.value })} />
      </label>
      <div className="contrast-fields">
        <label>
          Low
          <NumberField value={low} onCommit={(value) => setWindow([value, high])} />
        </label>
        <label>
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
