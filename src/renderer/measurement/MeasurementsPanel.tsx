import { IconX } from '@tabler/icons-react'
import type { Metric } from '../../core/settings/schema'
import { formatCount, formatScore, type ObjectScores, type ScoreMetric } from './objectScores'

/**
 * The open image's objects and their scores, like ImageJ's Results table:
 * numbered as the export numbers them (and as drawn on the outlines), with
 * the image's mean. A row selects its outline, and the reverse. A channel
 * without a threshold shows "–" with a way to set it.
 */
export function MeasurementsPanel(props: {
  imageName: string | null
  /** Null while the image is measured. */
  scores: ObjectScores | null
  /** The metrics to choose from (the settings'); one is listed at a time. */
  metrics: ScoreMetric[]
  onMetricChange: (metric: Metric) => void
  /** The image's selected object; clicking a row selects it, as clicking it on the image does. */
  selectedObject: string | null
  onSelectObject: (id: string | null) => void
  error: string | null
  /** The open image's threshold scope in words ("patient 1"). */
  scopeDescription: string | null
  onSetThreshold: (channel: string) => void
  onClose: () => void
}) {
  const { scores } = props
  return (
    <section className="floating-panel stage-panel" aria-label="Measurements">
      <div className="panel-title">
        <span>
          Measurements {props.imageName && <span className="panel-sub">· {props.imageName}</span>}
        </span>
        <button type="button" className="icon" onClick={props.onClose} title="Close (M)" aria-label="Close">
          <IconX aria-hidden="true" size={14} stroke={1.8} />
        </button>
      </div>
      {props.metrics.length > 1 && scores && (
        <label className="row metric-choice muted">
          Showing
          <select value={scores.metric} onChange={(event) => props.onMetricChange(event.target.value as Metric)}>
            {props.metrics.map(({ metric, name }) => (
              <option key={metric} value={metric}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {props.error && <p className="error">{props.error}</p>}
      {!scores ? (
        !props.error && <p className="muted">Measuring…</p>
      ) : scores.rows.length === 0 ? (
        <p className="muted">No objects on this image yet.</p>
      ) : (
        <ScoreTable scores={scores} selected={props.selectedObject} onSelect={props.onSelectObject} />
      )}
      {scores?.missing.map((channel) => (
        <p key={channel} className="muted missing-note">
          No {channel} threshold{props.scopeDescription ? ` for ${props.scopeDescription}` : ''}.{' '}
          <button type="button" className="text-button accent" onClick={() => props.onSetThreshold(channel)}>
            Set threshold…
          </button>
        </p>
      ))}
    </section>
  )
}

function ScoreTable(props: { scores: ObjectScores; selected: string | null; onSelect: (id: string | null) => void }) {
  const { scores } = props
  const missing = (at: number) => (scores.missing.includes(scores.channels[at]) ? 'num missing' : 'num')
  return (
    <div className="table-wrap score-table">
      <table>
        <thead>
          <tr>
            <th>#</th>
            {scores.showArea && <th className="num">Area (px)</th>}
            {scores.channels.map((channel) => (
              <th key={channel} className="num" title={`${channel} ${scores.name}`}>
                {channel}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {scores.rows.map((row) => (
            <tr
              key={row.id}
              className={row.id === props.selected ? 'selected' : undefined}
              aria-selected={row.id === props.selected}
              title="Select this object: its outline, and its own values in the threshold histogram"
              onClick={() => props.onSelect(row.id === props.selected ? null : row.id)}
            >
              <td>{row.number}</td>
              {scores.showArea && <td className="num">{formatCount(row.area)}</td>}
              {row.values.map((value, at) => (
                <td key={scores.channels[at]} className={missing(at)}>
                  {formatScore(value, scores.whole)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Mean</td>
            {scores.showArea && <td className="num">{formatCount(scores.meanArea)}</td>}
            {scores.means.map((value, at) => (
              <td key={scores.channels[at]} className={missing(at)}>
                {formatScore(value, false)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
