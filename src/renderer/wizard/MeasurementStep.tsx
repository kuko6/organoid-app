import { IconArrowDown, IconArrowUp, IconX } from '@tabler/icons-react'
import { usesThreshold } from '../../core/measurement/metrics'
import { measuredChannels } from '../../core/settings/channelRules'
import {
  columnName,
  duplicateColumnNames,
  measurementColumnIds,
  moveColumn,
  patternFields,
  renameColumn,
  SUMMARY_COUNT_COLUMNS,
} from '../../core/settings/columns'
import {
  addClass,
  addSummary,
  removeClass,
  removeSummary,
  setThresholdScope,
  toggleMetric,
  toggleSummaryField,
  toggleThresholdChannel,
  updateClass,
  updateSummary,
} from '../../core/settings/edit'
import type { Settings } from '../../core/settings/schema'
import { COLUMN_DESCRIPTIONS, CONVERSIONS, METRIC_GROUPS } from './measurementOptions'

/**
 * How objects are measured and exported: the conversion, the metrics, how
 * thresholds are shared, and the export's columns and summary sheets.
 */
export function MeasurementStep(props: {
  settings: Settings
  onChange: (settings: Settings) => void
  /** Where measured channels are chosen: the wizard's Channels step, or nowhere once a project exists. */
  measuredNote: string
  /**
   * Classes objects already have (an open project's): they can't be renamed
   * or removed here, since the objects keep the name.
   */
  lockedClasses?: readonly string[]
}) {
  const { settings, onChange } = props
  const { measurement } = settings
  const measured = measuredChannels(settings)
  const fields = patternFields(settings)
  const thresholdMetrics = measurement.metrics.filter(usesThreshold)

  return (
    <div className="measurement-step">
      <section>
        <h3>Measured channels</h3>
        {measured.length > 0 ? (
          <p>
            {measured.join(', ')} <span className="muted">({props.measuredNote})</span>
          </p>
        ) : (
          <p className="error">No channel is measured ({props.measuredNote}).</p>
        )}
      </section>

      <section>
        <h3>Conversion</h3>
        <p className="muted">How pixel values become the numbers that are measured and thresholded.</p>
        <div className="choices">
          {CONVERSIONS.map((option) => (
            <label key={option.value} className={`choice${measurement.conversion === option.value ? ' selected' : ''}`}>
              <input
                type="radio"
                name="conversion"
                checked={measurement.conversion === option.value}
                onChange={() => onChange({ ...settings, measurement: { ...measurement, conversion: option.value } })}
              />
              <span>
                <strong>{option.name}</strong>
                <span className="muted">{option.description}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3>Metrics</h3>
        <p className="muted">Measured per object and channel; each becomes a column of the export.</p>
        <div className="metric-groups">
          {METRIC_GROUPS.map((group) => (
            <div key={group.name} className="metric-group">
              <h4>{group.name}</h4>
              {group.note && <p className="muted">{group.note}</p>}
              {group.metrics.map(({ metric, name, description }) => {
                const on = measurement.metrics.includes(metric)
                const last = on && measurement.metrics.length === 1
                return (
                  <label key={metric} className="choice" title={last ? 'At least one metric is needed' : undefined}>
                    <input type="checkbox" checked={on} disabled={last} onChange={() => onChange(toggleMetric(settings, metric))} />
                    <span>
                      <strong>{name}</strong>
                      <span className="muted">{description}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3>Thresholds</h3>
        <p className="muted">A threshold splits a channel's pixels into signal and background. You set the values in the workspace.</p>
        <div className="form-grid">
          <label>
            One threshold
            <select
              value={measurement.thresholds.scope === 'field' ? `field:${measurement.thresholds.field ?? ''}` : measurement.thresholds.scope}
              onChange={(event) => {
                const [scope, field] = event.target.value.split(':') as [Settings['measurement']['thresholds']['scope'], string?]
                onChange(setThresholdScope(settings, scope, field))
              }}
            >
              <option value="none">None: no thresholds</option>
              <option value="global">For all images</option>
              {fields.map((field) => (
                <option key={field} value={`field:${field}`}>
                  Per {field}
                </option>
              ))}
              <option value="image">Per image</option>
            </select>
          </label>
          {measurement.thresholds.scope !== 'none' && (
            <div className="wide">
              <span>Thresholded channels</span>
              <div className="chips">
                {measured.map((label) => (
                  <button
                    key={label}
                    type="button"
                    className={`chip${measurement.thresholds.channels.includes(label) ? ' selected' : ''}`}
                    onClick={() => onChange(toggleThresholdChannel(settings, label))}
                  >
                    {label}
                  </button>
                ))}
                {measured.length === 0 && <span className="muted">Measured channels can be thresholded.</span>}
              </div>
            </div>
          )}
        </div>
        {measurement.thresholds.scope === 'none' && thresholdMetrics.length > 0 && (
          <p className="error">
            Without thresholds, every pixel counts as signal in the threshold metrics you chose.
          </p>
        )}
      </section>

      <ClassesSection settings={settings} locked={props.lockedClasses ?? []} onChange={onChange} />

      <ExportSection settings={settings} fields={fields} onChange={onChange} />
    </div>
  )
}

function ClassesSection(props: { settings: Settings; locked: readonly string[]; onChange: (settings: Settings) => void }) {
  const { settings, onChange } = props
  const { classes } = settings.segmentation
  const names = classes.map((each) => each.name.trim())
  const duplicates = names.filter((name, at) => names.indexOf(name) !== at)
  return (
    <section>
      <h3>Object classes</h3>
      <p className="muted">
        Kinds of objects. New outlines get the first class; X in the workspace switches an object to the first class
        that isn't measured and back. Objects of a class that isn't measured stay on the image but are left out of the
        measurements and the export.
      </p>
      <div className="class-rows">
        {classes.map((each, index) => {
          const locked = props.locked.includes(each.name)
          return (
            <div key={index} className="class-row">
              <input
                type="color"
                value={each.color}
                aria-label={`Colour of ${each.name}`}
                onChange={(event) => onChange(updateClass(settings, index, { color: event.target.value }))}
              />
              <input
                value={each.name}
                disabled={locked}
                title={locked ? 'Objects in this project have this class, so its name stays' : undefined}
                aria-label="Class name"
                onChange={(event) => onChange(updateClass(settings, index, { name: event.target.value }))}
                onBlur={(event) => onChange(updateClass(settings, index, { name: event.target.value.trim() }))}
              />
              <label className="row">
                <input
                  type="checkbox"
                  checked={each.measured}
                  onChange={() => onChange(updateClass(settings, index, { measured: !each.measured }))}
                />
                Measured
              </label>
              <button
                type="button"
                className="icon"
                disabled={locked || classes.length === 1}
                aria-label={`Remove ${each.name}`}
                onClick={() => onChange(removeClass(settings, index))}
              >
                <IconX aria-hidden="true" size={14} stroke={1.8} />
              </button>
            </div>
          )
        })}
      </div>
      {duplicates.length > 0 && <p className="error">More than one class is called {duplicates.join(', ')}.</p>}
      {!classes.some((each) => each.measured) && <p className="error">At least one class must be measured.</p>}
      <button type="button" onClick={() => onChange(addClass(settings))}>
        Add class
      </button>
    </section>
  )
}

function ExportSection(props: { settings: Settings; fields: string[]; onChange: (settings: Settings) => void }) {
  const { settings, fields, onChange } = props
  const ids = measurementColumnIds(settings)
  const summaries = settings.export.summaries
  const duplicates = duplicateColumnNames(settings)
  const describe = (id: string) =>
    COLUMN_DESCRIPTIONS[id] ??
    METRIC_GROUPS.flatMap((group) => group.metrics).find((each) => each.metric === id)?.name ??
    (fields.includes(id) ? 'Field from the file names' : '')

  const nameField = (id: string) => (
    <input
      value={settings.export.columns[id] ?? ''}
      placeholder={id}
      spellCheck={false}
      aria-label={`Export name of ${id}`}
      onChange={(event) => onChange(renameColumn(settings, id, event.target.value))}
      onBlur={(event) => onChange(renameColumn(settings, id, event.target.value.trim()))}
    />
  )

  return (
    <section>
      <h3>Export</h3>
      <p className="muted">
        The measurements table has a row per object and channel. Rename a column to match what your analysis expects;
        leave it empty to keep its name.
      </p>
      <div className="table-scroll export-columns">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Column</th>
              <th>Name in the export</th>
            </tr>
          </thead>
          <tbody>
            {ids.map((id, at) => (
              <tr key={id}>
                <td>
                  <span className="order">
                    <button
                      type="button"
                      className="icon"
                      disabled={at === 0}
                      aria-label={`Move ${id} earlier`}
                      onClick={() => onChange(moveColumn(settings, id, -1))}
                    >
                      <IconArrowUp aria-hidden="true" size={13} stroke={1.8} />
                    </button>
                    <button
                      type="button"
                      className="icon"
                      disabled={at === ids.length - 1}
                      aria-label={`Move ${id} later`}
                      onClick={() => onChange(moveColumn(settings, id, 1))}
                    >
                      <IconArrowDown aria-hidden="true" size={13} stroke={1.8} />
                    </button>
                  </span>
                </td>
                <td>
                  <span className="mono">{id}</span> <span className="muted">{describe(id)}</span>
                </td>
                <td>{nameField(id)}</td>
              </tr>
            ))}
            {summaries.length > 0 &&
              SUMMARY_COUNT_COLUMNS.map((id) => (
                <tr key={id}>
                  <td className="muted">summaries</td>
                  <td>
                    <span className="mono">{id}</span> <span className="muted">{describe(id)}</span>
                  </td>
                  <td>{nameField(id)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="muted export-preview">
        Columns: <span className="mono">{ids.map((id) => columnName(settings, id)).join(', ')}</span>
      </p>
      {duplicates.length > 0 && <p className="error">More than one column is called {duplicates.join(', ')}.</p>}

      <h4>Summary sheets</h4>
      <p className="muted">
        Extra sheets in the workbook with the mean of every metric per group, e.g. per sample. Summary columns are
        named mean_&lt;metric&gt;_&lt;channel&gt;.
      </p>
      {summaries.map((summary, index) => (
        <div key={index} className="summary-row">
          <input
            value={summary.name}
            aria-label="Sheet name"
            onChange={(event) => onChange(updateSummary(settings, index, { name: event.target.value }))}
            onBlur={(event) => onChange(updateSummary(settings, index, { name: event.target.value.trim() }))}
          />
          <div className="chips" aria-label="Grouped by">
            {fields.map((field) => (
              <button
                key={field}
                type="button"
                className={`chip${summary.by.includes(field) ? ' selected' : ''}`}
                onClick={() => onChange(toggleSummaryField(settings, index, field))}
              >
                {field}
              </button>
            ))}
          </div>
          <select
            value={summary.weight}
            aria-label="Weighting"
            onChange={(event) => onChange(updateSummary(settings, index, { weight: event.target.value as typeof summary.weight }))}
          >
            <option value="object">Each object counts once</option>
            <option value="image">Each image counts once</option>
          </select>
          <button type="button" className="icon" aria-label={`Remove ${summary.name}`} onClick={() => onChange(removeSummary(settings, index))}>
            <IconX aria-hidden="true" size={14} stroke={1.8} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange(addSummary(settings))}>
        Add summary sheet
      </button>
    </section>
  )
}
