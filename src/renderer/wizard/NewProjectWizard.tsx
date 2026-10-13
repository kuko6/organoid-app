import { useMemo, useState } from 'react'
import { rankTemplates } from '../../core/grouping/detectTemplate'
import { groupingProblems } from '../../core/grouping/groupFiles'
import { DEFAULT_PROJECT_FOLDER } from '../../core/project/constants'
import type { OpenedProject, SavedTemplates } from '../../core/protocol'
import { settingsProblems, type Settings } from '../../core/settings/schema'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { baseName, callCore, chooseFolder, errorText, joinPath } from '../lib/coreClient'
import { ChannelsStep } from '../settings/ChannelsStep'
import { FilesStep } from '../settings/FilesStep'
import { MeasurementStep } from '../settings/MeasurementStep'
import { SaveTemplate } from '../settings/SaveTemplate'
import { TemplateStep } from './TemplateStep'
import { useGrouping } from '../settings/useGrouping'

const STEPS = ['Template', 'Files → images', 'Channels', 'Measurement', 'Project'] as const

export function NewProjectWizard(props: {
  dataRoot: string
  paths: string[]
  saved: SavedTemplates
  onCreated: (project: OpenedProject) => void
  onCancel: () => void
}) {
  const [saved, setSaved] = useState(props.saved)
  const ranked = useMemo(
    () => rankTemplates(props.paths, [...BUILT_IN_TEMPLATES, ...saved.templates]),
    [props.paths, saved],
  )
  const [step, setStep] = useState(0)
  const [templateName, setTemplateName] = useState(ranked[0].template.name)
  const [settings, setSettings] = useState<Settings>(() => structuredClone(ranked[0].template))
  const [name, setName] = useState(baseName(props.dataRoot))
  const [projectDir, setProjectDir] = useState(joinPath(props.dataRoot, DEFAULT_PROJECT_FOLDER))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const grouping = useGrouping(props.paths, settings)

  const problems = useMemo(() => settingsProblems(settings), [settings])
  // The template itself can be fine while these files don't fit it.
  const blocking = useMemo(
    () => [...problems, ...('result' in grouping ? groupingProblems(grouping.result) : [])],
    [problems, grouping],
  )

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
          <TemplateStep
            ranked={ranked}
            saved={saved}
            selected={templateName}
            files={props.paths.length}
            onPick={pickTemplate}
            onSavedChange={setSaved}
          />
        )}
        {step === 1 && <FilesStep settings={settings} paths={props.paths} grouping={grouping} onChange={setSettings} />}
        {step === 2 && <ChannelsStep settings={settings} grouping={grouping} onChange={setSettings} />}
        {step === 3 && <MeasurementStep settings={settings} onChange={setSettings} measuredNote="choose them in the Channels step" />}
        {step === 4 && (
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
            {blocking.length > 0 && (
              <div className="problems">
                <strong>Fix these first:</strong>
                <ul>
                  {blocking.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            )}
            <h3>Save as a template (optional)</h3>
            <SaveTemplate
              settings={settings}
              savedNames={saved.templates.map((template) => template.name)}
              valid={problems.length === 0}
              onSaved={() => void callCore('listTemplates', {}).then(setSaved)}
            />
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
            disabled={busy || blocking.length > 0 || !name.trim()}
            onClick={create}
          >
            Create project
          </button>
        )}
      </footer>
    </main>
  )
}
