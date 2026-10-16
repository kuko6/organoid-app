import { IconShare, IconTrash } from '@tabler/icons-react'
import { useState } from 'react'
import type { TemplateFit } from '../../core/grouping/detectTemplate'
import type { SavedTemplates } from '../../core/protocol'
import type { Settings } from '../../core/settings/schema'
import { templateFileName } from '../../core/settings/templateNames'
import { fitText } from './wizardSummary'
import { callCore, chooseFile, chooseSaveFile, errorText } from '../lib/coreClient'

/**
 * The top of the wizard's Files step: the built-in and saved templates as
 * starting points, ranked by how well they fit the folder. Saved ones can be
 * removed; any can be saved as a file to share, and a shared file can be added.
 */
export function StartingPoint(props: {
  ranked: readonly TemplateFit[]
  saved: SavedTemplates
  selected: string
  files: number
  onPick: (template: Settings) => void
  onSavedChange: (saved: SavedTemplates) => void
}) {
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null)
  const savedNames = new Set(props.saved.templates.map((template) => template.name))

  const run = async (task: () => Promise<string | null>) => {
    setStatus(null)
    try {
      const text = await task()
      if (text) setStatus({ text, error: false })
    } catch (cause) {
      setStatus({ text: errorText(cause), error: true })
    }
  }

  const load = () =>
    run(async () => {
      const file = await chooseFile('Choose a template file')
      if (!file) return null
      const added = await callCore('importTemplate', { file })
      props.onSavedChange(await callCore('listTemplates', {}))
      props.onPick(added)
      return `Added "${added.name}" to your templates.`
    })

  const share = (template: Settings) =>
    run(async () => {
      const file = await chooseSaveFile('Save the template as a file', templateFileName(template.name))
      if (!file) return null
      await callCore('exportTemplate', { settings: template, file })
      return `Saved as ${file}.`
    })

  const remove = (template: Settings) =>
    run(async () => {
      if (!window.confirm(`Remove the template "${template.name}"? Projects made from it keep their settings.`)) return null
      await callCore('removeTemplate', { name: template.name })
      props.onSavedChange(await callCore('listTemplates', {}))
      return null
    })

  return (
    <section className="wizard-section">
      <div className="section-head">
        <div>
          <h2>Starting point</h2>
          <p className="muted">
            Ranked by how well each fits the {props.files} files in this folder. You can change everything below.
          </p>
        </div>
        <button type="button" className="quiet small" onClick={load}>
          Load a template file…
        </button>
      </div>
      {status && <p className={status.error ? 'error' : 'muted'}>{status.text}</p>}
      <div className="choices">
        {props.ranked.map((fit) => {
          const { template } = fit
          const saved = savedNames.has(template.name)
          const selected = template.name === props.selected
          return (
            <div
              key={template.name}
              className={`choice template-card${selected ? ' selected' : ''}`}
              title={template.description}
            >
              <label>
                <input type="radio" name="starting-point" checked={selected} onChange={() => props.onPick(template)} />
                <span className="choice-body">
                  <span className="choice-name">
                    {template.name}
                    {saved && <span className="tag">Saved</span>}
                  </span>
                  {template.description && <span className="choice-text">{template.description}</span>}
                  <span className="template-fit">{fitText(fit)}</span>
                </span>
              </label>
              <span className="template-actions">
                <button
                  type="button"
                  className="icon"
                  title="Save as a file to share"
                  aria-label={`Share ${template.name}`}
                  onClick={() => share(template)}
                >
                  <IconShare aria-hidden="true" size={14} stroke={1.8} />
                </button>
                {saved && (
                  <button
                    type="button"
                    className="icon"
                    title="Remove"
                    aria-label={`Remove ${template.name}`}
                    onClick={() => remove(template)}
                  >
                    <IconTrash aria-hidden="true" size={14} stroke={1.8} />
                  </button>
                )}
              </span>
            </div>
          )
        })}
      </div>
      {props.saved.broken.length > 0 && (
        <p className="error">
          Some saved templates can't be read: {props.saved.broken.map((entry) => entry.problem).join(' ')}
        </p>
      )}
    </section>
  )
}
