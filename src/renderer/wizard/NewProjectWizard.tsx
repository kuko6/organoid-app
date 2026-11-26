import { IconCheck } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { rankTemplates } from '../../core/grouping/detectTemplate'
import { groupingProblems } from '../../core/grouping/groupFiles'
import type { ListedProject, OpenedProject, SavedTemplates } from '../../core/protocol'
import { settingsProblems, type Settings } from '../../core/settings/schema'
import { BUILT_IN_TEMPLATES } from '../../core/settings/templates'
import { baseName, callCore, chooseImageFolder, errorText } from '../lib/coreClient'
import { ChannelsStep } from '../settings/ChannelsStep'
import { FilesStep } from '../settings/FilesStep'
import { MeasurementStep } from '../settings/MeasurementStep'
import { SamplesStep } from '../settings/SamplesStep'
import { samplesSummary } from '../settings/samplesView'
import { Steps, type Step } from '../settings/Steps'
import { useGrouping } from '../settings/useGrouping'
import { useSampleImages } from '../settings/useSampleImages'
import { shortPath } from '../start/recentProjects'
import { ImageFolder } from './ImageFolder'
import { ProjectStep } from './ProjectStep'
import { StartingPoint } from './StartingPoint'
import { channelsSummary, filesSummary, measurementSummary, projectSummary } from './wizardSummary'

type StepId = 'files' | 'samples' | 'channels' | 'measurement' | 'project'

const STEPS: readonly Step<StepId>[] = [
  { id: 'files', label: 'Files' },
  { id: 'samples', label: 'Samples' },
  { id: 'channels', label: 'Channels' },
  { id: 'measurement', label: 'Measurement' },
  { id: 'project', label: 'Project' },
]

/** No image folder chosen yet: nothing to group (one array, so memos keep). */
const NO_PATHS: string[] = []

export function NewProjectWizard(props: {
  saved: SavedTemplates
  /** The home folder, so paths below it read ~/… */
  home: string
  /** Opens a project: the one just created, or one the image folder already has. */
  onProject: (project: OpenedProject) => void
  onCancel: () => void
}) {
  const [saved, setSaved] = useState(props.saved)
  // The images, chosen as the Files step's first question; the other steps wait for them.
  const [folder, setFolder] = useState<{ root: string; paths: string[] } | null>(null)
  // Projects already made from that folder, offered before making another.
  const [existing, setExisting] = useState<ListedProject[]>([])
  const paths = folder?.paths ?? NO_PATHS
  const ranked = useMemo(() => rankTemplates(paths, [...BUILT_IN_TEMPLATES, ...saved.templates]), [paths, saved])
  const [step, setStep] = useState(0)
  // Steps can be revisited in any order once reached; the ones before the furthest reached are done.
  const [reached, setReached] = useState(0)
  const [templateName, setTemplateName] = useState(ranked[0].template.name)
  const [settings, setSettings] = useState<Settings>(() => structuredClone(ranked[0].template))
  const [name, setName] = useState('')
  // Where the project folder goes: null for the app's project library, else a folder the person chose.
  const [location, setLocation] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const grouping = useGrouping(paths, settings)
  const sampleImages = useSampleImages(paths, settings)
  const samplesText = samplesSummary(settings, sampleImages.imageKeys, sampleImages.noun)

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
  const summaries: Record<StepId, string> = {
    files: filesSummary(result, settings),
    samples: samplesText,
    channels: channelsSummary(settings),
    measurement: measurementSummary(settings),
    project: projectSummary(result),
  }
  const current = STEPS[step].id
  const summary = summaries[current]
  const next = STEPS[step + 1]

  const pickTemplate = (template: Settings) => {
    setTemplateName(template.name)
    setSettings(structuredClone(template))
  }

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(false)
    }
  }

  /**
   * The image folder, first or again. A starting point and a name nobody has
   * changed follow it (the best fit, the folder's name); edited ones stay.
   */
  const chooseFolder = () =>
    run(async () => {
      const root = await chooseImageFolder()
      if (!root) return
      const [scan, found] = await Promise.all([
        callCore('scanFolder', { root }),
        callCore('projectsForData', { dataRoot: root }),
      ])
      const templates = [...BUILT_IN_TEMPLATES, ...saved.templates]
      const picked = templates.find((template) => template.name === templateName)
      if (picked && JSON.stringify(picked) === JSON.stringify(settings)) {
        pickTemplate(rankTemplates(scan.paths, templates)[0].template)
      }
      if (!name.trim() || (folder && name === baseName(folder.root))) setName(baseName(root))
      setFolder({ root, paths: scan.paths })
      setExisting(found)
    })

  const openExisting = (entry: ListedProject) =>
    run(async () => props.onProject(await callCore('openProject', { projectDir: entry.projectDir })))

  const create = () =>
    run(async () => {
      if (!folder) return
      props.onProject(await callCore('createProject', { parent: location, dataRoot: folder.root, name, settings }))
    })

  return (
    <main className="wizard">
      <header className="wizard-header">
        <div className="wizard-column">
          <div className="wizard-title">
            <h1>New project</h1>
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
          {current === 'files' && (
            <>
              <ImageFolder
                folder={folder && { path: shortPath(folder.root, props.home), root: folder.root, files: folder.paths.length }}
                existing={existing}
                busy={busy}
                onChoose={chooseFolder}
                onOpen={openExisting}
              />
              {folder && (
                <>
                  <StartingPoint
                    ranked={ranked}
                    saved={saved}
                    selected={templateName}
                    files={folder.paths.length}
                    onPick={pickTemplate}
                    onSavedChange={setSaved}
                  />
                  <FilesStep settings={settings} paths={folder.paths} grouping={grouping} onChange={setSettings} />
                </>
              )}
            </>
          )}
          {current === 'samples' && <SamplesStep settings={settings} images={sampleImages} onUpdate={setSettings} />}
          {current === 'channels' && <ChannelsStep settings={settings} grouping={grouping} onChange={setSettings} />}
          {current === 'measurement' && (
            <MeasurementStep
              settings={settings}
              image={result?.images[0]}
              onChange={setSettings}
              measuredNote="choose them in the Channels step"
            />
          )}
          {current === 'project' && (
            <ProjectStep
              settings={settings}
              result={result}
              name={name}
              onName={setName}
              location={location}
              onLocation={setLocation}
              blocking={blocking}
              valid={problems.length === 0}
              saved={saved}
              onSavedChange={setSaved}
              samplesText={samplesText}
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
            // Until the images are chosen, choosing them is the primary action.
            <button
              className={folder ? 'primary' : undefined}
              disabled={!folder}
              title={folder ? undefined : 'Choose the folder with your images first'}
              onClick={() => goTo(step + 1)}
            >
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
