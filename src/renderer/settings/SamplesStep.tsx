import { IconPlus, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import { patternFields } from '../../core/settings/columns'
import {
  addSampleField,
  addSampleValue,
  assignSampleValue,
  removeSampleField,
  removeSampleValue,
  renameSampleField,
  renameSampleValue,
  setLeaveOutOptions,
  setLeftOut,
  setSampleKey,
  unusedFieldName,
  type SampleField,
} from '../../core/settings/samples'
import type { Settings } from '../../core/settings/schema'
import { Menu } from '../lib/Menu'
import { Notice } from '../lib/Notice'
import { Select } from '../lib/Select'
import { useMenuButton } from '../lib/useMenuButton'
import { CommitInput } from './CommitInput'
import { PlateLayout, type PaintMode } from './PlateLayout'
import { SampleTable } from './SampleTable'
import { editorKeys, fieldSummary, fieldValues, leftOutSummary, parsePlateMap, pasteTargets } from './samplesView'
import type { SampleImages } from './useSampleImages'

/** What a click on the plate does: give the selected value, or leave out. */
type Brush = { kind: 'value'; value: string } | { kind: 'out' }

/**
 * The Samples step: what each well (or image) holds, such as cell line,
 * treatment or patient, and which ones are left out. Each field becomes a
 * field of every image, so cutoffs, summary sheets and columns can follow
 * it. Edits are updates of the latest settings, so a fast drag across wells
 * loses no well.
 */
export function SamplesStep(props: {
  settings: Settings
  images: SampleImages
  onUpdate: (update: (settings: Settings) => Settings) => void
}) {
  const { settings } = props
  const { key, imageKeys, wells, noun } = props.images
  const fields = settings.samples.fields
  const samples = { ...settings.samples, key }
  const keys = editorKeys(samples, imageKeys, wells)
  const [current, setCurrent] = useState(0)
  const [brushes, setBrushes] = useState<Record<string, Brush>>({})
  const [menuOpen, setMenuOpen] = useState(false)
  const { group, button, close, buttonProps } = useMenuButton<HTMLDivElement>(menuOpen, setMenuOpen)

  const field: SampleField | null = fields[Math.min(current, fields.length - 1)] ?? null
  const values = field ? fieldValues(field, samples, imageKeys) : []
  // The field's chosen chip while it still exists, else its first value.
  const stored = field ? brushes[field.name] : undefined
  const brush: Brush | null =
    stored && (stored.kind === 'out' || values.some((entry) => entry.value === stored.value))
      ? stored
      : values[0]
        ? { kind: 'value', value: values[0].value }
        : null
  const pick = (next: Brush) => field && setBrushes({ ...brushes, [field.name]: next })

  /** Every edit names the key it was made for, so the samples keep meaning what was shown. */
  const edit = (change: (settings: Settings) => Settings) =>
    props.onUpdate((latest) => change(latest.samples.key === key ? latest : setSampleKey(latest, key)))

  const addField = (from?: SampleField['from']) => {
    close()
    const name = unusedFieldName(settings, patternFields(settings), 'New field')
    edit((latest) => addSampleField(latest, name, from))
    setCurrent(fields.length)
  }

  const paint = (targets: string[], mode: PaintMode) => {
    if (mode !== 'value') return edit((latest) => setLeftOut(latest, targets, mode === 'out', keys))
    if (field && brush?.kind === 'value') {
      const { value } = brush
      edit((latest) => assignSampleValue(latest, field.name, targets, value, keys))
    }
  }

  const paste = (text: string) => {
    if (!field || !wells) return
    const byValue = new Map<string | null, string[]>()
    for (const { well, value } of pasteTargets(parsePlateMap(text), wells)) {
      byValue.set(value, [...(byValue.get(value) ?? []), well])
    }
    edit((latest) =>
      [...byValue].reduce((next, [value, targets]) => assignSampleValue(next, field.name, targets, value, keys), latest),
    )
  }

  const renameField = (name: string) => {
    if (!field || name === '' || fields.some((each) => each.name === name) || patternFields(settings).includes(name)) return
    const brushOf = brushes[field.name]
    edit((latest) => renameSampleField(latest, field.name, name))
    if (brushOf) setBrushes({ ...brushes, [name]: brushOf })
  }

  const renameValue = (from: string, to: string) => {
    if (!field || to === '') return
    edit((latest) => renameSampleValue(latest, field.name, from, to, keys))
    pick({ kind: 'value', value: to })
  }

  const addValue = () => {
    if (!field) return
    let number = values.length + 1
    while (values.some((entry) => entry.value === `Value ${number}`)) number += 1
    const value = `Value ${number}`
    edit((latest) => addSampleValue(latest, field.name, value))
    pick({ kind: 'value', value })
  }

  const selected = brush?.kind === 'value' ? values.find((entry) => entry.value === brush.value) : undefined
  const { measure, inSummaries } = settings.samples.leaveOut
  const keyOptions = patternFields(settings).map((name) => ({ value: name, label: name }))

  return (
    <div className="samples-step">
      <section className="wizard-section">
        <div className="section-head">
          <div>
            <h2>{wells ? "What's in each well" : "What's in each image"}</h2>
            <p className="muted">
              Name what differs between {noun}s, like cell line, treatment or patient. Each becomes a column in the export,
              and cutoffs and summary sheets can follow it.
            </p>
          </div>
          {keyOptions.length > 1 && key !== null && (
            <div className="field samples-key">
              <span className="field-label">Given per</span>
              <Select
                label="Given per"
                value={key}
                options={keyOptions}
                title="The field from the file names the samples are given for"
                onChange={(next) => props.onUpdate((latest) => setSampleKey(latest, next))}
              />
            </div>
          )}
        </div>

        {imageKeys.length === 0 ? (
          <Notice kind="warning" title="No images yet">
            Choose the image folder and check how file names are read in the Files step.
          </Notice>
        ) : (
          <div className="samples-editor">
            <div className="sample-fields" ref={group}>
              <span className="field-label">Fields</span>
              {fields.map((each, at) => (
                <button
                  key={each.name}
                  type="button"
                  className={`sample-field${each === field ? ' selected' : ''}`}
                  aria-pressed={each === field}
                  onClick={() => setCurrent(at)}
                >
                  <span>{each.name}</span>
                  <span className="muted">{fieldValues(each, samples, imageKeys).length}</span>
                </button>
              ))}
              {fields.length === 0 && <span className="muted">No fields yet.</span>}
              {wells ? (
                <>
                  <button type="button" className="quiet small with-icon" {...buttonProps}>
                    <IconPlus aria-hidden="true" size={14} stroke={1.8} />
                    Add field
                  </button>
                  {menuOpen && (
                    <Menu
                      label="Add field"
                      anchor={button}
                      onClose={close}
                      items={[
                        { id: 'row', label: 'One value per row', onSelect: () => addField('row') },
                        { id: 'column', label: 'One value per column', onSelect: () => addField('column') },
                        { id: 'empty', label: 'Empty, to paint', onSelect: () => addField() },
                      ]}
                    />
                  )}
                </>
              ) : (
                <button type="button" className="quiet small with-icon" onClick={() => addField()}>
                  <IconPlus aria-hidden="true" size={14} stroke={1.8} />
                  Add field
                </button>
              )}
              {field && (
                <div className="sample-field-edit">
                  <span className="field-label">Name</span>
                  <CommitInput label="Field name" value={field.name} onCommit={renameField} />
                  <button
                    type="button"
                    className="quiet small with-icon"
                    onClick={() => {
                      edit((latest) => removeSampleField(latest, field.name))
                      setCurrent(Math.max(0, current - 1))
                    }}
                  >
                    <IconTrash aria-hidden="true" size={14} stroke={1.8} />
                    Remove field
                  </button>
                </div>
              )}
            </div>

            <div className="samples-main">
              {wells && field && (
                <>
                  <div className="chips" role="group" aria-label={`Values of ${field.name}`}>
                    {values.map((entry) => (
                      <button
                        key={entry.value}
                        type="button"
                        className={`chip${brush?.kind === 'value' && brush.value === entry.value ? ' selected' : ''}`}
                        aria-pressed={brush?.kind === 'value' && brush.value === entry.value}
                        title={`Paint ${entry.value}`}
                        onClick={() => pick({ kind: 'value', value: entry.value })}
                      >
                        <span className="swatch" style={{ background: `var(--value-${entry.colour})` }} />
                        {entry.value}
                        <span className="chip-value">{entry.count}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`chip${brush?.kind === 'out' ? ' selected' : ''}`}
                      aria-pressed={brush?.kind === 'out'}
                      title="Leave wells out, or take left-out wells back in"
                      onClick={() => pick({ kind: 'out' })}
                    >
                      <span className="swatch out" />
                      Leave out
                    </button>
                    <button type="button" className="quiet small with-icon" onClick={addValue}>
                      <IconPlus aria-hidden="true" size={14} stroke={1.8} />
                      Add value
                    </button>
                  </div>
                  {selected && (
                    <div className="sample-value-edit">
                      <span className="field-label">Value</span>
                      <CommitInput
                        label="Value name"
                        value={selected.value}
                        onCommit={(text) => renameValue(selected.value, text)}
                      />
                      {selected.listed && (
                        <button
                          type="button"
                          className="quiet small with-icon"
                          title={field.from ? `Its wells go back to their ${field.from}` : 'Its wells lose this value'}
                          onClick={() => edit((latest) => removeSampleValue(latest, field.name, selected.value))}
                        >
                          <IconTrash aria-hidden="true" size={14} stroke={1.8} />
                          Remove value
                        </button>
                      )}
                    </div>
                  )}
                  <p className="field-hint">
                    Click or drag across wells to give them the selected value. A row letter or column number fills the
                    whole row or column. ⌘V pastes a plate map copied from Excel.
                  </p>
                </>
              )}
              {wells ? (
                <PlateLayout
                  wells={wells}
                  imageKeys={imageKeys}
                  field={field}
                  values={values}
                  samples={samples}
                  brush={brush === null ? null : brush.kind}
                  onPaint={paint}
                  onPaste={paste}
                />
              ) : (
                <SampleTable
                  keyName={key ?? 'image'}
                  imageKeys={imageKeys}
                  samples={samples}
                  onValue={(name, target, value) =>
                    edit((latest) => assignSampleValue(latest, name, [target], value, keys))
                  }
                  onLeaveOut={(target, out) => edit((latest) => setLeftOut(latest, [target], out, keys))}
                />
              )}
              <div className="samples-summary muted">
                {wells && field && <span>{fieldSummary(field, values, samples, imageKeys, noun)}</span>}
                <span>{leftOutSummary(samples, imageKeys, noun)}</span>
              </div>
              <div className="leave-out-options">
                <label>
                  <input
                    type="checkbox"
                    checked={measure}
                    onChange={() => edit((latest) => setLeaveOutOptions(latest, { measure: !measure }))}
                  />
                  Still measure left-out {noun}s
                </label>
                <label className={measure ? undefined : 'disabled'}>
                  <input
                    type="checkbox"
                    checked={measure && inSummaries}
                    disabled={!measure}
                    onChange={() => edit((latest) => setLeaveOutOptions(latest, { inSummaries: !inSummaries }))}
                  />
                  Include them in summary sheets
                </label>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
