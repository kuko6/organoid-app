import { useMemo, useState } from 'react'
import { rankTemplates } from '../../core/grouping/detectTemplate'
import { groupFiles, type GroupingResult } from '../../core/grouping/groupFiles'
import { DEFAULT_PROJECT_FOLDER } from '../../core/project/constants'
import type { OpenedProject } from '../../core/protocol'
import { SettingsSchema, type Settings } from '../../core/settings/schema'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { baseName, callCore, chooseFolder, errorText, joinPath } from '../coreClient'
import { ChannelsStep } from './ChannelsStep'
import { FilesStep } from './FilesStep'

const STEPS = ['Template', 'Files → images', 'Channels', 'Project'] as const

export type Grouping = { result: GroupingResult } | { error: string }

export function NewProjectWizard(props: {
  dataRoot: string
  paths: string[]
  onCreated: (project: OpenedProject) => void
  onCancel: () => void
}) {
  const ranked = useMemo(() => rankTemplates(props.paths, BUILT_IN_TEMPLATES), [props.paths])
  const [step, setStep] = useState(0)
  const [templateName, setTemplateName] = useState(ranked[0].template.name)
  const [settings, setSettings] = useState<Settings>(() => structuredClone(ranked[0].template))
  const [name, setName] = useState(baseName(props.dataRoot))
  const [projectDir, setProjectDir] = useState(joinPath(props.dataRoot, DEFAULT_PROJECT_FOLDER))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The draft may be mid-edit (e.g. half-typed regex), so grouping can fail.
  const grouping: Grouping = useMemo(() => {
    try {
      return { result: groupFiles(props.paths, settings) }
    } catch (cause) {
      return { error: errorText(cause) }
    }
  }, [props.paths, settings])

  const validation = useMemo(() => SettingsSchema.safeParse(settings), [settings])
  const problems = validation.success
    ? []
    : validation.error.issues.map((issue) => `${issue.path.join(' › ') || 'settings'}: ${issue.message}`)

  const pickTemplate = (template: Settings) => {
    setTemplateName(template.name)
    setSettings(structuredClone(template))
  }

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      props.onCreated(
        await callCore('createProject', { projectDir, dataRoot: props.dataRoot, name, settings }),
      )
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  const chooseLocation = async () => {
    const dir = await chooseFolder('Choose where to save the project')
    if (dir) setProjectDir(dir)
  }

  return (
    <main className="wizard">
      <header className="wizard-header">
        <h1>New project</h1>
        <span className="muted">{props.dataRoot}</span>
        <ol className="wizard-steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index === step ? 'current' : index < step ? 'done' : ''}>
              <button onClick={() => setStep(index)}>{label}</button>
            </li>
          ))}
        </ol>
      </header>

      <section className="wizard-body">
        {step === 0 && (
          <div className="template-list">
            <p className="muted">
              Templates are ranked by how well they fit the {props.paths.length} files in this folder.
            </p>
            {ranked.map((fit) => (
              <button
                key={fit.template.name}
                className={`template-option ${fit.template.name === templateName ? 'selected' : ''}`}
                onClick={() => pickTemplate(fit.template)}
              >
                <strong>{fit.template.name}</strong>
                <span className="muted">{fit.template.description}</span>
                <span>
                  {fit.complete} complete images · {fit.images} images · {fit.issues} issues
                </span>
              </button>
            ))}
          </div>
        )}
        {step === 1 && <FilesStep settings={settings} paths={props.paths} grouping={grouping} onChange={setSettings} />}
        {step === 2 && <ChannelsStep settings={settings} grouping={grouping} onChange={setSettings} />}
        {step === 3 && (
          <div className="project-step">
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label>
              Location
              <span className="row">
                <input value={projectDir} onChange={(event) => setProjectDir(event.target.value)} />
                <button onClick={chooseLocation}>Choose…</button>
              </span>
            </label>
            <p className="muted">
              The project folder holds project.json (settings, thresholds, progress) and one GeoJSON
              file of annotations per image. Your image files are never modified.
            </p>
            {problems.length > 0 && (
              <div className="problems">
                <strong>Fix these first:</strong>
                <ul>
                  {problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <footer className="wizard-footer">
        {error && <span className="error">{error}</span>}
        <button onClick={props.onCancel}>Cancel</button>
        {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
        {step < STEPS.length - 1 ? (
          <button className="primary" onClick={() => setStep(step + 1)}>
            Next
          </button>
        ) : (
          <button
            className="primary"
            disabled={busy || problems.length > 0 || !name.trim()}
            onClick={create}
          >
            Create project
          </button>
        )}
      </footer>
    </main>
  )
}
