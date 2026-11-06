import { IconX } from '@tabler/icons-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { groupingProblems, type GroupedImage } from '../../core/grouping/groupFiles'
import type { ProjectFile } from '../../core/project/projectFile'
import { changesGrouping } from '../../core/settings/edit'
import { settingsProblems, type Settings } from '../../core/settings/schema'
import { callCore, errorText, revealProject } from '../lib/coreClient'
import { ChannelsStep } from './ChannelsStep'
import { FilesStep } from './FilesStep'
import { MeasurementStep } from './MeasurementStep'
import { SaveTemplate } from './SaveTemplate'
import { Steps, type Step } from './Steps'
import { useGrouping } from './useGrouping'
import {
  regroupingSummary,
  renameChannelState,
  settingsChangeNotes,
  trackRename,
  type ChannelRenames,
} from './settingsChanges'

type Tab = 'files' | 'channels' | 'measurement' | 'template'

const TABS: readonly Step<Tab>[] = [
  { id: 'files', label: 'Files' },
  { id: 'channels', label: 'Channels' },
  { id: 'measurement', label: 'Measurement' },
  { id: 'template', label: 'Save as template' },
]

/** How many removed image names the dialog lists before "and N more". */
const LISTED_NAMES = 6

/**
 * An open project's settings: the wizard's steps over a draft, saved as a
 * whole or dropped. Measurement changes save in place; changes to file
 * grouping or channels reload the project (`onReconfigure`), after saying
 * which images keep their names. A modal <dialog> keeps focus inside and
 * closes on Esc.
 */
export function ProjectSettingsDialog(props: {
  file: ProjectFile
  /** The data folder, null when it can't be found (files and channels can't be checked then). */
  dataRoot: string | null
  projectDir: string
  /** The images as currently grouped, and their objects per image name. */
  images: readonly GroupedImage[]
  counts: Readonly<Record<string, number>>
  onSave: (settings: Settings) => void
  onReconfigure: (patch: Pick<ProjectFile, 'settings' | 'thresholds' | 'display'>) => void
  onClose: () => void
}) {
  const { file } = props
  const [draft, setDraft] = useState(file.settings)
  const [renames, setRenames] = useState<ChannelRenames>({})
  const [tab, setTab] = useState<Tab>('measurement')
  const [paths, setPaths] = useState<string[] | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [savedNames, setSavedNames] = useState<string[] | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    if (!props.dataRoot) return
    callCore('scanFolder', { root: props.dataRoot, skip: [props.projectDir] }).then(
      (scan) => setPaths(scan.paths),
      (cause: unknown) => setScanError(errorText(cause)),
    )
  }, [props.dataRoot, props.projectDir])
  const listTemplates = () =>
    callCore('listTemplates', {}).then(
      (saved) => setSavedNames(saved.templates.map((template) => template.name)),
      () => setSavedNames([]),
    )
  useEffect(() => void listTemplates(), [])

  const grouping = useGrouping(paths ?? [], draft)
  const problems = useMemo(() => settingsProblems(draft), [draft])
  const regroups = changesGrouping(file.settings, draft)
  const summary =
    regroups && paths && 'result' in grouping
      ? regroupingSummary(props.images, grouping.result.images, { statuses: file.statuses, counts: props.counts })
      : null
  // Checked only when regrouping: a measurement change leaves the images as they are.
  const blocking = [
    ...problems,
    ...(regroups && 'result' in grouping ? groupingProblems(grouping.result) : []),
  ]
  const notes = settingsChangeNotes(file.settings, draft, file.thresholds)
  const renamed = Object.entries(renames)
  const changed = JSON.stringify(draft) !== JSON.stringify(file.settings)
  const risky = (summary?.removedWithWork.length ?? 0) > 0
  const canSave = changed && blocking.length === 0 && (!regroups || (summary !== null && (!risky || acknowledged)))

  const save = () => {
    if (!regroups) return props.onSave(draft)
    props.onReconfigure({ settings: draft, ...renameChannelState(file, renames) })
  }

  const noFolder = !props.dataRoot ? (
    <p className="error">The data folder can't be found ({file.dataFolder.absolute}), so files and channels can't be checked.</p>
  ) : scanError ? (
    <p className="error">{scanError}</p>
  ) : !paths ? (
    <p className="muted">Reading the data folder…</p>
  ) : null

  return (
    <dialog
      ref={dialog}
      className="settings-dialog"
      aria-labelledby="settings-title"
      // Esc: the dialog's own cancel, routed through onClose so React decides.
      onCancel={(event) => {
        event.preventDefault()
        props.onClose()
      }}
    >
      <header>
        <div className="row">
          <h2 id="settings-title">Project settings</h2>
          <span className="spacer" />
          <button
            type="button"
            className="quiet small"
            title="Show the project's folder (settings, outlines, progress) in Finder"
            onClick={() => void revealProject(props.projectDir)}
          >
            Show in Finder
          </button>
          <button type="button" className="icon" aria-label="Close" onClick={props.onClose}>
            <IconX aria-hidden="true" size={16} stroke={1.8} />
          </button>
        </div>
        <Steps steps={TABS} current={tab} onSelect={setTab} />
      </header>
      <div className="settings-body">
        {tab === 'measurement' && (
          <MeasurementStep
            settings={draft}
            image={'result' in grouping ? grouping.result.images[0] : props.images[0]}
            onChange={setDraft}
            measuredNote="choose them on the Channels tab"
          />
        )}
        {tab === 'template' && (
          <SaveTemplate
            settings={draft}
            savedNames={savedNames}
            valid={problems.length === 0}
            onSaved={() => void listTemplates()}
          />
        )}
        {(tab === 'files' || tab === 'channels') &&
          (noFolder ??
            (tab === 'files' ? (
              <FilesStep settings={draft} paths={paths ?? []} grouping={grouping} onChange={setDraft} />
            ) : (
              <ChannelsStep
                settings={draft}
                grouping={grouping}
                onChange={setDraft}
                onRename={(from, to) => setRenames((current) => trackRename(current, from, to))}
              />
            )))}
      </div>
      <footer>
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
        {notes.map((note) => (
          <p key={note} className="settings-note">
            {note}
          </p>
        ))}
        {regroups && (
          <div className="regrouping">
            <p>
              Changing files or channels reloads the project.
              {summary &&
                ` ${summary.kept} of ${props.images.length} images keep their names` +
                  (summary.added.length > 0 ? `, ${summary.added.length} are new` : '') +
                  '.'}
            </p>
            {summary && summary.removed.length > 0 && (
              <p className={risky ? 'error' : 'muted'}>
                {summary.removed.length} images leave the project: {summary.removed.slice(0, LISTED_NAMES).join(', ')}
                {summary.removed.length > LISTED_NAMES && ` and ${summary.removed.length - LISTED_NAMES} more`}.
                {risky &&
                  ` ${summary.removedWithWork.length} of them have objects or are marked done; their annotations stay in the project folder and come back if the settings change back.`}
              </p>
            )}
            {renamed.length > 0 && (
              <p className="muted">
                Thresholds and display settings move to the renamed channels:{' '}
                {renamed.map(([from, to]) => `${from} → ${to}`).join(', ')}.
              </p>
            )}
            {risky && (
              <label className="row">
                <input type="checkbox" checked={acknowledged} onChange={() => setAcknowledged(!acknowledged)} />
                Save anyway
              </label>
            )}
          </div>
        )}
        <div className="row">
          <span className="spacer" />
          <button type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={!canSave} onClick={save}>
            {regroups ? 'Save and reload' : 'Save'}
          </button>
        </div>
      </footer>
    </dialog>
  )
}
