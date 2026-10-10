import { IconEye, IconEyeOff, IconX } from '@tabler/icons-react'
import { domainValue, type MeasurementDomain } from '../../core/measurement/conversion'
import type { Thresholds } from '../../core/measurement/thresholds'
import type { Metric } from '../../core/settings/schema'
import { formatScore, type ObjectScores, type ScoreMetric } from './objectScores'
import { NumberField } from './NumberField'

export type ThresholdChannel = {
  label: string
  /** Display colour (the swatch). */
  color: string
  /** From this image's plane: slider bounds and rounding. */
  domain: MeasurementDomain
}

export type ThresholdEditor = {
  /** The open image's scope value, and in words ("patient 5"). */
  key: string
  description: string
  /** Every scope value of the project, each in words. */
  keys: { key: string; description: string }[]
  values: Thresholds
  channels: ThresholdChannel[]
  onChange: (key: string, channel: string, value: number | null) => void
  /** The channel whose pixels at or above its cutoff are highlighted. */
  preview: string | null
  onPreview: (channel: string | null) => void
}

/**
 * Thresholds and the open image's scores, floating at the top left of the
 * image. Cutoffs apply to every image with the same scope value (e.g. every
 * image of a patient); scores follow them as they change.
 */
export function MeasurementPanel(props: {
  thresholds: ThresholdEditor | null
  scores: ObjectScores | null
  /** The metrics to choose from (the settings'); one is listed at a time. */
  metrics: ScoreMetric[]
  onMetricChange: (metric: Metric) => void
  error: string | null
  onClose: () => void
}) {
  const { thresholds, scores } = props
  return (
    <aside className="floating-panel measurement-panel" aria-label="Measurements">
      <header className="row">
        <strong>Measurements</strong>
        <span className="spacer" />
        <button type="button" className="icon" onClick={props.onClose} title="Close (M)" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </header>
      {thresholds && <ThresholdSection editor={thresholds} />}
      {props.error && <p className="error">{props.error}</p>}
      {scores && <ScoreTable scores={scores} metrics={props.metrics} onMetricChange={props.onMetricChange} />}
    </aside>
  )
}

function ThresholdSection({ editor }: { editor: ThresholdEditor }) {
  const current = editor.values[editor.key] ?? {}
  const missing = editor.keys.filter(({ key }) => editor.channels.some((channel) => editor.values[key]?.[channel.label] === undefined))
  return (
    <section className="threshold-section">
      <h3>Thresholds for {editor.description}</h3>
      {editor.channels.map((channel) => {
        const value = current[channel.label]
        const { min, max, integer } = channel.domain
        const previewing = editor.preview === channel.label
        const set = (next: number) => editor.onChange(editor.key, channel.label, domainValue(next, channel.domain))
        return (
          <div key={channel.label} className="threshold-row">
            <span className="swatch" style={{ background: channel.color }} />
            <span className="channel-label">{channel.label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={integer ? 1 : 'any'}
              value={value ?? min}
              aria-label={`${channel.label} threshold`}
              onChange={(event) => set(Number(event.target.value))}
            />
            <NumberField
              value={value}
              placeholder="none"
              title="Values at or above this count; empty scores with 0"
              onCommit={(next) => (set(next), true)}
              onClear={() => editor.onChange(editor.key, channel.label, null)}
            />
            <button
              type="button"
              className={`icon${previewing ? ' selected' : ''}`}
              aria-pressed={previewing}
              title={previewing ? 'Hide the highlight' : `Highlight ${channel.label} pixels at or above the threshold`}
              onClick={() => editor.onPreview(previewing ? null : channel.label)}
            >
              {previewing ? <IconEye aria-hidden="true" size={15} stroke={1.8} /> : <IconEyeOff aria-hidden="true" size={15} stroke={1.8} />}
            </button>
          </div>
        )
      })}
      {editor.keys.length > 1 && (
        <details className="threshold-all">
          <summary className={missing.length > 0 ? 'error' : 'muted'}>
            All values ({missing.length > 0 ? `${missing.length} incomplete` : 'complete'})
          </summary>
          <table>
            <thead>
              <tr>
                <th />
                {editor.channels.map((channel) => (
                  <th key={channel.label}>{channel.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {editor.keys.map(({ key, description }) => (
                <tr key={key} className={key === editor.key ? 'current' : undefined}>
                  <td>{description}</td>
                  {editor.channels.map((channel) => (
                    <td key={channel.label}>
                      <NumberField
                        value={editor.values[key]?.[channel.label]}
                        placeholder="none"
                        onCommit={(next) => (editor.onChange(key, channel.label, domainValue(next, channel.domain)), true)}
                        onClear={() => editor.onChange(key, channel.label, null)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  )
}

function ScoreTable(props: { scores: ObjectScores; metrics: ScoreMetric[]; onMetricChange: (metric: Metric) => void }) {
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
                <tr key={row.id}>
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
