import { IconCheck } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { rankTemplates } from '../../core/grouping/detectTemplate'
import { groupingProblems } from '../../core/grouping/groupFiles'
import { DEFAULT_PROJECT_FOLDER } from '../../core/project/constants'
import type { OpenedProject, SavedTemplates } from '../../core/protocol'
import { settingsProblems, type Settings } from '../../core/settings/schema'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { baseName, callCore, errorText, joinPath } from '../lib/coreClient'
import { ChannelsStep } from '../settings/ChannelsStep'
import { FilesStep } from '../settings/FilesStep'
import { MeasurementStep } from '../settings/MeasurementStep'
import { Steps, type Step } from '../settings/Steps'
import { useGrouping } from '../settings/useGrouping'
import { ProjectStep } from './ProjectStep'
import { StartingPoint } from './StartingPoint'
import { channelsSummary, filesSummary, measurementSummary, projectSummary } from './wizardSummary'

type StepId = 'files' | 'channels' | 'measurement' | 'project'

const STEPS: readonly Step<StepId>[] = [
  { id: 'files', label: 'Files' },
  { id: 'channels', label: 'Channels' },
  { id: 'measurement', label: 'Measurement' },
  { id: 'project', label: 'Project' },
]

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
  // Steps can be revisited in any order once reached; the ones before the furthest reached are done.
  const [reached, setReached] = useState(0)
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

  const goTo = (index: number) => {
    setStep(index)
    setReached((current) => Math.max(current, index))
  }
  const indexOf = (id: StepId) => STEPS.findIndex((candidate) => candidate.id === id)

  const result = 'result' in grouping ? grouping.result : null
  const summary = [
    filesSummary(result, settings),
    channelsSummary(settings),
    measurementSummary(settings),
    projectSummary(result),
  ][step]
  const next = STEPS[step + 1]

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

  return (
    <main className="wizard">
      <header className="wizard-header">
        <div className="wizard-column">
          <div className="wizard-title">
            <h1>New project</h1>
            <span className="mono muted">
              {props.dataRoot} · {props.paths.length} files
            </span>
          </div>
          <Steps
            steps={STEPS}
            current={STEPS[step].id}
            done={(id) => indexOf(id) < reached}
            reachable={(id) => indexOf(id) <= reached}
            onSelect={(id) => goTo(indexOf(id))}
          />
        </div>
      </header>

      {/* Keyed by step, so each step opens scrolled to its top. */}
      <section key={step} className="wizard-body">
        <div className="wizard-column">
          {step === 0 && (
            <>
              <StartingPoint
                ranked={ranked}
                saved={saved}
                selected={templateName}
                files={props.paths.length}
                onPick={pickTemplate}
                onSavedChange={setSaved}
              />
              <FilesStep settings={settings} paths={props.paths} grouping={grouping} onChange={setSettings} />
            </>
          )}
          {step === 1 && <ChannelsStep settings={settings} grouping={grouping} onChange={setSettings} />}
          {step === 2 && (
            <MeasurementStep
              settings={settings}
              image={result?.images[0]}
              onChange={setSettings}
              measuredNote="choose them in the Channels step"
            />
          )}
          {step === 3 && (
            <ProjectStep
              settings={settings}
              result={result}
              name={name}
              onName={setName}
              projectDir={projectDir}
              onProjectDir={setProjectDir}
              blocking={blocking}
              valid={problems.length === 0}
              saved={saved}
              onSavedChange={setSaved}
              onStep={(id) => goTo(indexOf(id))}
            />
          )}
        </div>
      </section>

      <footer className="wizard-footer">
        <div className="wizard-column">
          {error ? <span className="error">{error}</span> : <span className="muted">{summary}</span>}
          <span className="spacer" />
          <button className="quiet" onClick={props.onCancel}>
            Cancel
          </button>
          {step > 0 && <button onClick={() => goTo(step - 1)}>Back</button>}
          {next ? (
            <button className="primary" onClick={() => goTo(step + 1)}>
              Next: {next.label}
            </button>
          ) : (
            <button className="primary with-icon" disabled={busy || blocking.length > 0 || !name.trim()} onClick={create}>
              <IconCheck aria-hidden="true" size={14} stroke={2.2} />
              Create project
            </button>
          )}
        </div>
      </footer>
    </main>
  )
}
