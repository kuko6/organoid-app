import { IconChevronRight, IconEye, IconEyeOff, IconX } from '@tabler/icons-react'
import { domainValue, type MeasurementDomain } from '../../core/measurement/conversion'
import type { Thresholds } from '../../core/measurement/thresholds'
import { NumberField } from '../lib/NumberField'
import { ThresholdHistogram, type HistogramValues } from './ThresholdHistogram'

export type ThresholdChannel = {
  label: string
  /** Display colour (the swatch). */
  color: string
  /** The colour its highlight and counted values are drawn in. */
  highlight: string
  /** From this image's plane: the histogram's axis and rounding. */
  domain: MeasurementDomain
}

export type ThresholdEditor = {
  /** The open image's scope value, and in words ("patient 5"). */
  key: string
  description: string
  /** What scope values are ("patient"), null for one global value. */
  scopeName: string | null
  /** Every scope value of the project: as listed under the scope name, and in words. */
  keys: { key: string; label: string; description: string }[]
  values: Thresholds
  channels: ThresholdChannel[]
  onChange: (key: string, channel: string, value: number | null) => void
  /** The channel being thresholded, one at a time. */
  selected: ThresholdChannel
  onSelect: (channel: string) => void
  /** Its values over the image and its objects; null while they are counted. */
  histogram: HistogramValues | null
  /** Whether its pixels at or above the cutoff are highlighted on the image. */
  highlight: boolean
  onHighlight: (on: boolean) => void
  log: boolean
  onLog: (on: boolean) => void
}

/**
 * The cutoffs for the open image's scope value (a patient, or the whole
 * project), one channel at a time as in ImageJ's Threshold dialog. A
 * channel's cutoff is set on its histogram, typed, or picked from the Auto
 * suggestions, with its counted pixels highlighted on the image as it moves.
 * Cutoffs apply to every image with the same scope value; scores follow them live.
 */
export function ThresholdPanel(props: { editor: ThresholdEditor; error: string | null; onClose: () => void }) {
  const { editor } = props
  const current = editor.values[editor.key] ?? {}
  const { selected } = editor
  const set = (value: number) => editor.onChange(editor.key, selected.label, domainValue(value, selected.domain))

  return (
    <section className="floating-panel stage-panel" aria-label="Thresholds">
      <div className="panel-title">
        <span>{editor.scopeName ? `Thresholds for ${editor.description}` : 'Thresholds'}</span>
        <button type="button" className="icon" onClick={props.onClose} title="Close (T)" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </div>
      {/* The channels, then how their histogram is drawn: like the channel editor's colour and Log. */}
      <div className="editor-row">
        <div className="chips threshold-channels" role="tablist" aria-label="Channel">
          {editor.channels.map((channel) => {
            const value = current[channel.label]
            const active = channel.label === selected.label
            return (
              <button
                key={channel.label}
                type="button"
                role="tab"
                aria-selected={active}
                className={`chip${active ? ' selected' : ''}`}
                title={value === undefined ? `No ${channel.label} threshold yet` : `${channel.label} cutoff: ${value}`}
                onClick={() => editor.onSelect(channel.label)}
              >
                <span className="swatch" style={{ background: channel.color }} />
                {channel.label}
                <span className="chip-value">{value ?? '–'}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="text-button"
          aria-pressed={editor.log}
          title={editor.log ? 'Show pixel counts on a linear scale' : 'Show pixel counts on a log scale, so faint signal shows'}
          onClick={() => editor.onLog(!editor.log)}
        >
          Log
        </button>
      </div>
      {props.error && <p className="error">{props.error}</p>}
      {editor.histogram ? (
        <ThresholdHistogram
          label={selected.label}
          values={editor.histogram}
          domain={selected.domain}
          cutoff={current[selected.label]}
          color={selected.color}
          highlight={selected.highlight}
          log={editor.log}
          onChange={set}
        />
      ) : (
        <p className="muted">Counting {selected.label} values…</p>
      )}
      <div className="cutoff">
        <label className="cutoff-field">
          {selected.label}
          <NumberField
            value={current[selected.label]}
            placeholder="none"
            title="Values at or above this count; empty scores with 0"
            onCommit={(next) => (set(next), true)}
            onClear={() => editor.onChange(editor.key, selected.label, null)}
          />
        </label>
        <button
          type="button"
          className={`chip${editor.highlight ? ' selected' : ''}`}
          aria-pressed={editor.highlight}
          aria-label="Highlight"
          title={editor.highlight ? 'Hide the highlight' : `Highlight ${selected.label} pixels at or above the threshold`}
          onClick={() => editor.onHighlight(!editor.highlight)}
        >
          {editor.highlight ? <IconEye aria-hidden="true" size={15} stroke={1.8} /> : <IconEyeOff aria-hidden="true" size={15} stroke={1.8} />}
        </button>
      </div>
      <AllThresholds editor={editor} />
    </section>
  )
}

/** Every scope value's cutoffs, editable in place; folded under the histogram. */
function AllThresholds({ editor }: { editor: ThresholdEditor }) {
  const missing = editor.keys.filter(({ key }) => editor.channels.some((channel) => editor.values[key]?.[channel.label] === undefined))
  return (
    <details className="disclosure">
      <summary>
        <IconChevronRight className="caret" aria-hidden="true" size={14} stroke={1.8} />
        All thresholds
        {missing.length > 0 && (
          <span className="disclosure-note">
            {missing.length} of {editor.keys.length} incomplete
          </span>
        )}
      </summary>
      <div className="table-wrap threshold-table">
        <table>
          <thead>
            <tr>
              <th className="scope-name">{editor.scopeName ?? ''}</th>
              {editor.channels.map((channel) => (
                <th key={channel.label}>
                  <span className="swatch" style={{ background: channel.color }} />
                  {channel.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {editor.keys.map(({ key, label, description }) => {
              const isCurrent = key === editor.key
              return (
                <tr key={key} className={isCurrent ? 'current' : undefined}>
                  <td title={isCurrent ? `The open image's ${description}` : description}>{label}</td>
                  {editor.channels.map((channel) => {
                    const value = editor.values[key]?.[channel.label]
                    return (
                      <td key={channel.label} className={value === undefined ? 'missing' : undefined}>
                        <NumberField
                          value={value}
                          placeholder="none"
                          title="Values at or above this count; empty scores with 0"
                          onCommit={(next) => (editor.onChange(key, channel.label, domainValue(next, channel.domain)), true)}
                          onClear={() => editor.onChange(key, channel.label, null)}
                        />
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </details>
  )
}
