import type { GroupedImage } from '../../core/grouping/groupFiles'
import { usesThreshold } from '../../core/measurement/metrics'
import { measuredChannels } from '../../core/settings/channelRules'
import { duplicateColumnNames, patternFields } from '../../core/settings/columns'
import { setThresholdScope, toggleThresholdChannel } from '../../core/settings/edit'
import type { Settings } from '../../core/settings/schema'
import { Notice } from '../lib/Notice'
import { ExportPreview } from './ExportPreview'
import { Fold } from './Fold'
import { CONVERSIONS, scopeHint } from './measurementOptions'
import { objectNoun } from './measurementPreview'
import { SummarySheets } from './SummarySheets'

type Scope = Settings['measurement']['thresholds']['scope']

/**
 * How objects are measured and exported: the measurements table as it will
 * look (its columns are edited in place), the two choices that change the
 * numbers, and under More options which channels get cutoffs and the
 * summary sheets.
 */
export function MeasurementStep(props: {
  settings: Settings
  /** The image whose fields fill the example table (the first one). */
  image: GroupedImage | undefined
  onChange: (settings: Settings) => void
  /** Where measured channels are chosen: the wizard's Channels step, or the dialog's Channels tab. */
  measuredNote: string
}) {
  const { settings, onChange } = props
  const { measurement } = settings
  const measured = measuredChannels(settings)
  const fields = patternFields(settings)
  const duplicates = duplicateColumnNames(settings)
  const needsCutoff = measurement.metrics.some(usesThreshold)
  const scope = measurement.thresholds.scope
  const conversion = CONVERSIONS.find((option) => option.value === measurement.conversion)
  const thresholded = measurement.thresholds.channels

  return (
    <div className="measurement-step">
      <section className="wizard-section">
        <h2>What you'll get</h2>
        <p className="muted">
          One row per {objectNoun(settings)} and channel in measurements.csv, shown with example values. Click a column
          to rename, move or remove it.
        </p>
        {measured.length === 0 && (
          <Notice kind="warning" title="No channel is measured">
            Tick Measured for the channels to score: {props.measuredNote}.
          </Notice>
        )}
        <ExportPreview settings={settings} image={props.image} onChange={onChange} />
        {duplicates.length > 0 && (
          <p className="error">More than one column is called {duplicates.join(', ')}. Rename one of them.</p>
        )}
      </section>

      <section className="wizard-section">
        <h2>Two choices that change the numbers</h2>
        <div className="form-columns">
          <label className="field">
            <span className="field-label">Brightness</span>
            <select
              value={measurement.conversion}
              onChange={(event) =>
                onChange({
                  ...settings,
                  measurement: { ...measurement, conversion: event.target.value as typeof measurement.conversion },
                })
              }
            >
              {CONVERSIONS.map((option) => (
                <option key={option.value} value={option.value} title={option.description}>
                  {option.name}
                </option>
              ))}
            </select>
            {conversion && (
              <span className="field-hint" title={conversion.description}>
                {conversion.summary}
              </span>
            )}
          </label>
          <label className="field">
            <span className="field-label">One cutoff for</span>
            <select
              value={scope === 'field' ? `field:${measurement.thresholds.field ?? ''}` : scope}
              onChange={(event) => {
                const [next, field] = event.target.value.split(':') as [Scope, string?]
                onChange(setThresholdScope(settings, next, field))
              }}
            >
              <option value="global">All images</option>
              {fields.map((field) => (
                <option key={field} value={`field:${field}`}>
                  Each {field}
                </option>
              ))}
              <option value="image">Each image</option>
              <option value="none">No cutoffs</option>
            </select>
            <span className={scope === 'none' && needsCutoff ? 'field-error' : 'field-hint'}>
              {scopeHint(scope, measurement.thresholds.field)}
            </span>
          </label>
        </div>
      </section>

      <Fold title="More options" text="Which channels get a cutoff, and summary sheets in the workbook">
        <div className="more-options">
          {scope !== 'none' && (
            <div className="field">
              <span className="field-label">Channels with a cutoff</span>
              <div className="chips">
                {measured.map((label) => (
                  <button
                    key={label}
                    type="button"
                    className={`chip${thresholded.includes(label) ? ' selected' : ''}`}
                    aria-pressed={thresholded.includes(label)}
                    onClick={() => onChange(toggleThresholdChannel(settings, label))}
                  >
                    {label}
                  </button>
                ))}
                {measured.length === 0 && <span className="muted">Measured channels can get a cutoff.</span>}
              </div>
              <span className="field-hint">You set a cutoff for each of them in the Thresholds panel (T).</span>
            </div>
          )}
          <SummarySheets settings={settings} onChange={onChange} />
        </div>
      </Fold>
    </div>
  )
}
