import type { GroupedImage } from '../../core/grouping/groupFiles'
import { readsChannels as metricsReadChannels, usesThreshold } from '../../core/measurement/metrics'
import { measuredChannels } from '../../core/settings/channelRules'
import { columnName, duplicateColumnNames, hiddenRowKeys, settingsFields, rowsPerChannel } from '../../core/settings/columns'
import { setThresholdScope, toggleThresholdChannel } from '../../core/settings/edit'
import { LEFT_OUT_FIELD } from '../../core/settings/samples'
import type { Settings } from '../../core/settings/schema'
import { Notice } from '../lib/Notice'
import { ExportPreview } from './ExportPreview'
import { Fold } from './Fold'
import { CONVERSIONS, scopeHint } from './measurementOptions'
import { objectNoun } from './measurementPreview'
import { SummarySheets } from './SummarySheets'
import { Select } from '../lib/Select'

type Scope = Settings['measurement']['thresholds']['scope']

/**
 * How objects are measured and exported: the measurements table as it will
 * look (its columns are edited in place), the two choices that change the
 * numbers, and under More options which channels get cutoffs and the
 * summary sheets. With only object metrics (the area) nothing reads a
 * channel, so brightness and cutoffs are left out.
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
  const fields = settingsFields(settings)
  const duplicates = duplicateColumnNames(settings)
  const rowKeys = hiddenRowKeys(settings).map((id) => columnName(settings, id))
  const needsCutoff = measurement.metrics.some(usesThreshold)
  const scope = measurement.thresholds.scope
  const conversion = CONVERSIONS.find((option) => option.value === measurement.conversion)
  const thresholded = measurement.thresholds.channels
  // Area alone needs no channel: brightness and cutoffs change nothing.
  const readsChannels = metricsReadChannels(measurement.metrics)
  const noun = objectNoun(settings)

  return (
    <div className="measurement-step">
      <section className="wizard-section">
        <h2>What you'll get</h2>
        <p className="muted">
          One row per {noun}
          {rowsPerChannel(settings) ? ' and channel' : ''} in measurements.csv, shown with example values. Click a column
          to rename, move or remove it.
        </p>
        {readsChannels && measured.length === 0 && (
          <Notice kind="warning" title="No channel is measured">
            Tick Measured for the channels to score: {props.measuredNote}.
          </Notice>
        )}
        <ExportPreview settings={settings} image={props.image} onChange={onChange} />
        {rowKeys.length > 0 && (
          <p className="field-hint">
            Without {rowKeys.join(', ')}, some rows can look the same. Add brings a removed column back.
          </p>
        )}
        {duplicates.length > 0 && (
          <p className="error">More than one column is called {duplicates.join(', ')}. Rename one of them.</p>
        )}
      </section>

      {readsChannels ? (
        <section className="wizard-section">
          <h2>Two choices that change the numbers</h2>
          <div className="form-columns">
            <div className="field">
              <span className="field-label">Brightness</span>
              <Select
                label="Brightness"
                value={measurement.conversion}
                options={CONVERSIONS.map((option) => ({
                  value: option.value,
                  label: option.name,
                  title: option.description,
                }))}
                onChange={(next) => onChange({ ...settings, measurement: { ...measurement, conversion: next } })}
              />
              {conversion && (
                <span className="field-hint" title={conversion.description}>
                  {conversion.summary}
                </span>
              )}
            </div>
            <div className="field">
              <span className="field-label">One cutoff for</span>
              <Select
                label="One cutoff for"
                value={scope === 'field' ? `field:${measurement.thresholds.field ?? ''}` : scope}
                options={[
                  { value: 'global', label: 'All images' },
                  // The left-out mark is a column, not something cutoffs differ by.
                  ...fields
                    .filter((field) => field !== LEFT_OUT_FIELD)
                    .map((field) => ({ value: `field:${field}`, label: `Each ${field}` })),
                  { value: 'image', label: 'Each image' },
                  { value: 'none', label: 'No cutoffs' },
                ]}
                onChange={(value) => {
                  const [next, field] = value.split(':') as [Scope, string?]
                  onChange(setThresholdScope(settings, next, field))
                }}
              />
              <span className={scope === 'none' && needsCutoff ? 'field-error' : 'field-hint'}>
                {scopeHint(scope, measurement.thresholds.field)}
              </span>
            </div>
          </div>
        </section>
      ) : (
        <section className="wizard-section">
          <p className="muted">
            Only the area is measured: the pixels inside each {noun}'s outline, so no channel, brightness or cutoff is
            involved. Add a measurement to the table to measure channels too.
          </p>
        </section>
      )}

      <Fold
        title="More options"
        text={readsChannels ? 'Which channels get a cutoff, and summary sheets in the workbook' : 'Summary sheets in the workbook'}
      >
        <div className="more-options">
          {readsChannels && scope !== 'none' && (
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
