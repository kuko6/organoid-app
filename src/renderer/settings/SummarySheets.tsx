import { IconPlus, IconX } from '@tabler/icons-react'
import { defaultColumnName, settingsFields, renameColumn, SUMMARY_COUNT_COLUMNS } from '../../core/settings/columns'
import { addSummary, removeSummary, toggleSummaryField, updateSummary } from '../../core/settings/edit'
import type { Settings } from '../../core/settings/schema'
import { COLUMN_DESCRIPTIONS } from './measurementOptions'
import { Select } from '../lib/Select'

/**
 * The workbook's extra sheets: the mean of every measurement per group of
 * objects (e.g. per sample), and the names of their count columns.
 */
export function SummarySheets(props: { settings: Settings; onChange: (settings: Settings) => void }) {
  const { settings, onChange } = props
  const fields = settingsFields(settings)
  const summaries = settings.export.summaries

  return (
    <div className="summary-sheets">
      <span className="field-label">Summary sheets</span>
      <span className="field-hint">
        Extra sheets in measurements.xlsx with the mean of every measurement per group, e.g. per sample. Their columns
        are named mean_&lt;measurement&gt;_&lt;channel&gt;.
      </span>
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
                aria-pressed={summary.by.includes(field)}
                onClick={() => onChange(toggleSummaryField(settings, index, field))}
              >
                {field}
              </button>
            ))}
          </div>
          <Select
            label="Weighting"
            value={summary.weight}
            options={[
              { value: 'object', label: 'Each object counts once' },
              { value: 'image', label: 'Each image counts once' },
            ]}
            onChange={(weight) => onChange(updateSummary(settings, index, { weight }))}
          />
          <button
            type="button"
            className="icon"
            aria-label={`Remove ${summary.name}`}
            onClick={() => onChange(removeSummary(settings, index))}
          >
            <IconX aria-hidden="true" size={14} stroke={1.8} />
          </button>
        </div>
      ))}
      <div className="row">
        <button type="button" className="with-icon" onClick={() => onChange(addSummary(settings))}>
          <IconPlus aria-hidden="true" size={14} stroke={1.8} />
          Add summary sheet
        </button>
      </div>
      {summaries.length > 0 && (
        <div className="summary-counts">
          {SUMMARY_COUNT_COLUMNS.map((id) => (
            <label key={id} className="field">
              <span className="field-label">{COLUMN_DESCRIPTIONS[id]}</span>
              <input
                value={settings.export.columns[id] ?? ''}
                placeholder={defaultColumnName(id)}
                spellCheck={false}
                aria-label={`Export name of ${id}`}
                onChange={(event) => onChange(renameColumn(settings, id, event.target.value))}
                onBlur={(event) => onChange(renameColumn(settings, id, event.target.value.trim()))}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
