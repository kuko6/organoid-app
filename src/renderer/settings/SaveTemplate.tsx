import { useState } from 'react'
import type { Settings } from '../../core/settings/schema'
import { isBuiltInName, templateFileName } from '../../core/settings/templateNames'
import { callCore, chooseSaveFile, errorText } from '../lib/coreClient'

/**
 * Saves settings as a template: into the user's list (offered when they
 * start a new project) or as a file to give to someone else. The name and
 * description are the template's own, edited here.
 */
export function SaveTemplate(props: {
  settings: Settings
  /** Names of the saved templates, null while they load. */
  savedNames: readonly string[] | null
  /** Whether the settings can be saved; the caller lists what to fix. */
  valid: boolean
  onSaved?: (template: Settings) => void
}) {
  // A built-in name can't be reused (nor its description, which describes
  // it), so settings made from a built-in template start blank.
  const fromBuiltIn = isBuiltInName(props.settings.name)
  const [name, setName] = useState(fromBuiltIn ? '' : props.settings.name)
  const [description, setDescription] = useState(fromBuiltIn ? '' : (props.settings.description ?? ''))
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const trimmed = name.trim()
  const builtIn = isBuiltInName(trimmed)
  const replaces = props.savedNames?.includes(trimmed) ?? false
  const template: Settings = { ...props.settings, name: trimmed, description: description.trim() || undefined }
  const ready = props.valid && trimmed !== '' && !builtIn && !busy

  const run = async (task: () => Promise<string | null>) => {
    setBusy(true)
    setStatus(null)
    try {
      const text = await task()
      if (text) setStatus({ text, error: false })
    } catch (cause) {
      setStatus({ text: errorText(cause), error: true })
    } finally {
      setBusy(false)
    }
  }

  const save = () =>
    run(async () => {
      const saved = await callCore('saveTemplate', { settings: template })
      props.onSaved?.(saved)
      return `Saved. "${saved.name}" is offered when you start a new project.`
    })

  const share = () =>
    run(async () => {
      const file = await chooseSaveFile('Save the template as a file', templateFileName(trimmed))
      if (!file) return null
      await callCore('exportTemplate', { settings: template, file })
      return `Saved as ${file}. Others can add it with "Load a template file…" in the new project wizard.`
    })

  return (
    <div className="save-template">
      <p className="muted">
        A template keeps these settings (files, channels, measurement and export) without the images or annotations,
        so the next project, yours or a colleague's, starts from them.
      </p>
      <div className="form-columns">
        <label className="field">
          <span className="field-label">Template name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
          {builtIn && <span className="field-error">A built-in template has this name. Choose another one.</span>}
          {replaces && <span className="field-hint">This replaces your saved template of the same name.</span>}
        </label>
        <label className="field wide">
          <span className="field-label">Description (optional)</span>
          <input value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
      </div>
      <div className="row">
        <button type="button" disabled={!ready} onClick={save}>
          {replaces ? 'Replace template' : 'Save as template'}
        </button>
        <button type="button" disabled={!ready} onClick={share}>
          Save as a file to share…
        </button>
      </div>
      {status && <p className={status.error ? 'error' : 'muted'}>{status.text}</p>}
    </div>
  )
}
