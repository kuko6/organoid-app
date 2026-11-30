import { IconCheck, IconX } from '@tabler/icons-react'
import { useRef, useState } from 'react'
import { AUTO_CONTRAST_PERCENTILES } from '../../core/images/pixels'
import type { ImageChannel } from '../../core/images/types'
import { DIGIT_CODES, keyLabel } from '../lib/commands'
import { KEYS } from './workspaceCommands'
import { Kbd } from '../lib/Kbd'
import { NumberField } from '../lib/NumberField'
import { useDismiss } from '../lib/useDismiss'
import type { ChannelPatch, ChannelView } from './channelDisplay'
import { ColourField } from '../lib/ColourField'
import { ContrastPlot } from './ContrastPlot'

/**
 * Channels, floating on the right edge of the image: the checkbox or name
 * shows or hides a channel (number keys too; Shift+number shows only that
 * one), and its colour square opens its colour and contrast in a panel to
 * the left. The list never moves when the editor opens.
 *
 * Below the channels, one more row shows or hides the outlines (H): they are
 * drawn over the image like another layer, so they are switched off in the
 * same place. Its square shows how they are drawn; the colour and style are
 * the person's own (Settings, ⌘,), not this project's.
 */
export function ChannelList(props: {
  channels: ChannelView[]
  /** The open image's planes, for the editor's histogram. */
  planes: readonly ImageChannel[]
  onToggle: (index: number) => void
  onChange: (label: string, patch: ChannelPatch) => void
  /** The kept outlines: whether they show, and the colour (CSS) and style they are drawn in. */
  outlines: { shown: boolean; colour: string; filled: boolean; onToggle: () => void }
}) {
  const [editing, setEditing] = useState<string | null>(null)
  // Kept while switching channels: it's how someone likes to read the plot.
  const [log, setLog] = useState(false)
  const edited = props.channels.find((channel) => channel.label === editing) ?? null
  const plane = props.planes.find((candidate) => candidate.label === editing)
  const { outlines } = props

  return (
    <div className="channels-anchor">
      <div className="floating-panel channel-list" aria-label="Channels">
        {props.channels.map((channel, index) => {
          // Number keys reach the first nine channels (workspaceCommands.ts).
          const code = DIGIT_CODES[index]
          const shortcut = code ? ` (${keyLabel({ code })}; ${keyLabel({ code, shift: true })} shows only this one)` : ''
          const open = editing === channel.label
          return (
            // Like the dock, rows don't keep focus after a click (see Dock.tsx).
            <div
              key={channel.label}
              className={['channel-row', !channel.visible && 'hidden', open && 'open'].filter(Boolean).join(' ')}
              onMouseDown={(event) => event.preventDefault()}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={channel.visible}
                className="channel-toggle"
                title={`${channel.visible ? 'Hide' : 'Show'} ${channel.label}${shortcut}`}
                onClick={() => props.onToggle(index)}
              >
                <span className={`channel-check${channel.visible ? ' on' : ''}`} aria-hidden="true">
                  <IconCheck size={12} stroke={3} />
                </span>
                <span className="channel-name">{channel.label}</span>
                {code ? <Kbd binding={{ code }} /> : <span />}
              </button>
              <button
                type="button"
                className="channel-colour"
                aria-expanded={open}
                aria-label={`Colour and contrast of ${channel.label}`}
                title={`${open ? 'Close' : 'Open'} the colour and contrast of ${channel.label}`}
                onClick={() => setEditing(open ? null : channel.label)}
              >
                <span className="swatch square" style={{ background: channel.color }} />
              </button>
            </div>
          )
        })}
        <div className="channel-list-separator" role="separator" />
        <div className={`channel-row${outlines.shown ? '' : ' hidden'}`} onMouseDown={(event) => event.preventDefault()}>
          <button
            type="button"
            role="checkbox"
            aria-checked={outlines.shown}
            className="channel-toggle"
            title={`${outlines.shown ? 'Hide' : 'Show'} the outlines (${keyLabel(KEYS.outlines)}). A selected object and the outline you are making always show`}
            onClick={outlines.onToggle}
          >
            <span className={`channel-check${outlines.shown ? ' on' : ''}`} aria-hidden="true">
              <IconCheck size={12} stroke={3} />
            </span>
            <span className="channel-name">Outlines</span>
            <Kbd binding={KEYS.outlines} />
          </button>
          <span className="outline-sample" aria-hidden="true">
            <span
              className="swatch square outline"
              style={{
                borderColor: outlines.colour,
                background: outlines.filled ? `color-mix(in srgb, ${outlines.colour} 30%, transparent)` : 'none',
              }}
            />
          </span>
        </div>
      </div>
      {edited && plane && (
        <ChannelEditor
          key={edited.label}
          channel={edited}
          plane={plane}
          log={log}
          onLog={setLog}
          onChange={(patch) => props.onChange(edited.label, patch)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

const [AUTO_LOW, AUTO_HIGH] = AUTO_CONTRAST_PERCENTILES
const percent = (fraction: number) => `${Number((fraction * 100).toPrecision(3))}%`
const AUTO_TITLE =
  `Fit the window to this image, clipping its darkest ${percent(AUTO_LOW)} ` +
  `and brightest ${percent(1 - AUTO_HIGH)}. Replaces the current window for every image.`

/** One channel's colour and contrast, beside the list with its top level with the list's. */
function ChannelEditor(props: {
  channel: ChannelView
  plane: ImageChannel
  log: boolean
  onLog: (log: boolean) => void
  onChange: (patch: ChannelPatch) => void
  onClose: () => void
}) {
  const { channel } = props
  const [low, high] = channel.contrast
  const [colourMenu, setColourMenu] = useState(false)
  const editor = useRef<HTMLDivElement>(null)
  // Esc closes the colour menu first, then the editor; clicks on the image leave it open.
  useDismiss(!colourMenu, editor, props.onClose, { outside: false })
  const setWindow = (next: [number, number]) => {
    if (!(next[0] < next[1])) return false
    props.onChange({ contrast: next })
    return true
  }

  return (
    <div className="floating-panel channel-editor" ref={editor} role="dialog" aria-label={`${channel.label} colour and contrast`}>
      <div className="channel-editor-title">
        <span>{channel.label}</span>
        <button type="button" className="icon" onClick={props.onClose} title="Close (Esc)" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </div>
      <div className="editor-row">
        <ColourField
          label={channel.label}
          color={channel.color}
          onChange={(color) => props.onChange({ color })}
          open={colourMenu}
          onOpenChange={setColourMenu}
        />
        <span className="row editor-actions">
          <button
            type="button"
            className="text-button"
            aria-pressed={props.log}
            title={props.log ? 'Show pixel counts on a linear scale' : 'Show pixel counts on a log scale, so faint signal shows'}
            onClick={() => props.onLog(!props.log)}
          >
            Log
          </button>
          <button type="button" className="text-button accent" title={AUTO_TITLE} onClick={() => props.onChange({ contrast: channel.autoContrast })}>
            Auto
          </button>
          <button
            type="button"
            className="text-button"
            title="Show the whole range of the pixel type"
            onClick={() => props.onChange({ contrast: null })}
          >
            Reset
          </button>
        </span>
      </div>
      <ContrastPlot label={channel.label} plane={props.plane} contrast={channel.contrast} color={channel.color} log={props.log} onChange={setWindow} />
      <div className="contrast-fields">
        <label>
          <span className="muted">Low</span>
          <NumberField value={low} onCommit={(value) => setWindow([value, high])} />
        </label>
        <label>
          <span className="muted">High</span>
          <NumberField value={high} onCommit={(value) => setWindow([low, value])} />
        </label>
      </div>
      <p className="muted">Applies to every image. Drag the handles or type the values.</p>
    </div>
  )
}
