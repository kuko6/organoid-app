import { IconChevronRight, IconEye, IconEyeOff, IconX } from '@tabler/icons-react'
import { domainValue, type MeasurementDomain } from '../../core/measurement/conversion'
import type { Thresholds } from '../../core/measurement/thresholds'
import type { Metric } from '../../core/settings/schema'
import { formatScore, type ObjectScores, type ScoreMetric } from './objectScores'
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
 * Thresholds and the open image's scores, floating at the top left of the
 * image. A channel's cutoff is set on its histogram, with its counted pixels
 * highlighted on the image as it moves. Cutoffs apply to every image with the
 * same scope value (e.g. every image of a patient); scores follow them live.
 */
export function MeasurementPanel(props: {
  thresholds: ThresholdEditor | null
  scores: ObjectScores | null
  /** The metrics to choose from (the settings'); one is listed at a time. */
  metrics: ScoreMetric[]
  onMetricChange: (metric: Metric) => void
  /** The image's selected object; clicking a row selects it, as clicking it on the image does. */
  selectedObject: string | null
  onSelectObject: (id: string | null) => void
  error: string | null
  /** Which of Thresholds and Measurements it shows, until they become panels of their own. */
  title: string
  onClose: () => void
}) {
  const { thresholds, scores } = props
  return (
    <aside className="floating-panel measurement-panel" aria-label={props.title}>
      <header className="row">
        <strong>{props.title}</strong>
        <span className="spacer" />
        <button type="button" className="icon" onClick={props.onClose} title="Close" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </header>
      {thresholds && <ThresholdSection editor={thresholds} />}
      {props.error && <p className="error">{props.error}</p>}
      {scores && (
        <ScoreTable
          scores={scores}
          metrics={props.metrics}
          onMetricChange={props.onMetricChange}
          selected={props.selectedObject}
          onSelect={props.onSelectObject}
        />
      )}
    </aside>
  )
}

function ThresholdSection({ editor }: { editor: ThresholdEditor }) {
  const current = editor.values[editor.key] ?? {}
  const missing = editor.keys.filter(({ key }) => editor.channels.some((channel) => editor.values[key]?.[channel.label] === undefined))
  const { selected } = editor
  const set = (value: number) => editor.onChange(editor.key, selected.label, domainValue(value, selected.domain))
  return (
    <section className="threshold-section">
      <h3>Thresholds for {editor.description}</h3>
      {editor.channels.length > 1 && (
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
                onClick={() => editor.onSelect(channel.label)}
              >
                <span className="swatch" style={{ background: channel.color }} />
                {channel.label}
                <span className={value === undefined ? 'error' : 'muted'}>{value ?? 'none'}</span>
              </button>
            )
          })}
        </div>
      )}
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
      <div className="row threshold-controls">
        <label className="row">
          {editor.channels.length === 1 && <span className="swatch" style={{ background: selected.color }} />}
          {selected.label}
          <NumberField
            value={current[selected.label]}
            placeholder="none"
            title="Values at or above this count; empty scores with 0"
            onCommit={(next) => (set(next), true)}
            onClear={() => editor.onChange(editor.key, selected.label, null)}
          />
        </label>
        <span className="spacer" />
        <button
          type="button"
          className={editor.log ? 'selected' : undefined}
          aria-pressed={editor.log}
          title="Log scale: small counts stay visible next to the background's peak"
          onClick={() => editor.onLog(!editor.log)}
        >
          Log
        </button>
        <button
          type="button"
          className={`icon${editor.highlight ? ' selected' : ''}`}
          aria-pressed={editor.highlight}
          title={editor.highlight ? 'Hide the highlight' : `Highlight ${selected.label} pixels at or above the threshold`}
          onClick={() => editor.onHighlight(!editor.highlight)}
        >
          {editor.highlight ? <IconEye aria-hidden="true" size={15} stroke={1.8} /> : <IconEyeOff aria-hidden="true" size={15} stroke={1.8} />}
        </button>
      </div>
      <details className="threshold-all">
        <summary className="row">
          <IconChevronRight className="caret" aria-hidden="true" size={13} stroke={1.8} />
          All thresholds
          <span className="spacer" />
          {missing.length > 0 && (
            <span className="error">
              {missing.length} of {editor.keys.length} incomplete
            </span>
          )}
        </summary>
        <div className="threshold-all-scroll">
          <table>
            <thead>
              <tr>
                <th className="scope-name">{editor.scopeName ?? ''}</th>
                {editor.channels.map((channel) => (
                  <th key={channel.label}>
                    <span className="row">
                      <span className="swatch" style={{ background: channel.color }} />
                      {channel.label}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {editor.keys.map(({ key, label, description }) => {
                const isCurrent = key === editor.key
                return (
                  <tr key={key} className={isCurrent ? 'current' : undefined}>
                    <td title={isCurrent ? `The open image's ${description}` : description}>
                      {label}
                    </td>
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
    </section>
  )
}

function ScoreTable(props: {
  scores: ObjectScores
  metrics: ScoreMetric[]
  onMetricChange: (metric: Metric) => void
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const { scores, metrics } = props
  return (
    <section className="score-section">
      <h3 className="row">
        Objects
        {metrics.length > 1 ? (
          <select
            value={scores.metric}
            aria-label="Metric"
            onChange={(event) => props.onMetricChange(event.target.value as Metric)}
          >
            {metrics.map(({ metric, name }) => (
              <option key={metric} value={metric}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <span className="muted">{scores.name}</span>
        )}
      </h3>
      {scores.rows.length === 0 ? (
        <p className="muted">No objects on this image yet.</p>
      ) : (
        <div className="score-scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                {scores.channels.map((channel) => (
                  <th key={channel}>{channel}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scores.rows.map((row) => (
                <tr
                  key={row.id}
                  className={row.id === props.selected ? 'selected' : undefined}
                  aria-selected={row.id === props.selected}
                  title="Select this object: the histogram shows its own values"
                  onClick={() => props.onSelect(row.id === props.selected ? null : row.id)}
                >
                  <td>{row.number}</td>
                  {row.values.map((value, at) => (
                    <td key={scores.channels[at]}>{formatScore(value, scores.whole)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Mean</td>
                {scores.means.map((value, at) => (
                  <td key={scores.channels[at]}>{formatScore(value, false)}</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  )
}
