import { IconX } from '@tabler/icons-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { groupingProblems, type GroupedImage } from '../../core/grouping/groupFiles'
import type { ProjectFile } from '../../core/project/projectFile'
import type { ReconfigureRequest } from '../workspace/Workspace'
import { changesGrouping } from '../../core/settings/edit'
import { settingsProblems, type Settings } from '../../core/settings/schema'
import { callCore, errorText, revealProject } from '../lib/coreClient'
import { ChannelsStep } from './ChannelsStep'
import { FilesStep } from './FilesStep'
import { ImageFolderField } from './ImageFolderField'
import { MeasurementStep } from './MeasurementStep'
import { SamplesStep } from './SamplesStep'
import { SaveTemplate } from './SaveTemplate'
import { Steps, type Step } from './Steps'
import { useGrouping } from './useGrouping'
import { useSampleImages } from './useSampleImages'
import {
  regroupingSummary,
  renameChannelState,
  settingsChangeNotes,
  trackRename,
  type ChannelRenames,
} from './settingsChanges'

type Tab = 'files' | 'samples' | 'channels' | 'measurement' | 'template'

const TABS: readonly Step<Tab>[] = [
  { id: 'files', label: 'Files' },
  { id: 'samples', label: 'Samples' },
  { id: 'channels', label: 'Channels' },
  { id: 'measurement', label: 'Measurement' },
  { id: 'template', label: 'Save as template' },
]

/** No data folder read yet: one array, so memos keep. */
const NO_PATHS: string[] = []

/** How many removed image names the dialog lists before "and N more". */
const LISTED_NAMES = 6

/**
 * An open project's settings: the wizard's steps over a draft, saved as a
 * whole or dropped. Measurement changes save in place; changes to file
 * grouping or channels, or a new image folder (images that moved), reload
 * the project (`onReconfigure`), after saying which images keep their names.
 * It opens on the Files tab while the image folder can't be found. A modal
 * <dialog> keeps focus inside and closes on Esc.
 */
export function ProjectSettingsDialog(props: {
  file: ProjectFile
  /** The data folder, null when it can't be found (until another is chosen, files and channels can't be checked). */
  dataRoot: string | null
  projectDir: string
  /** The images as currently grouped, and their objects per image name. */
  images: readonly GroupedImage[]
  counts: Readonly<Record<string, number>>
  onSave: (settings: Settings) => void
  onReconfigure: (request: ReconfigureRequest) => void
  onClose: () => void
}) {
  const { file } = props
  const [draft, setDraft] = useState(file.settings)
  const [renames, setRenames] = useState<ChannelRenames>({})
  const [dataRoot, setDataRoot] = useState(props.dataRoot)
  const [tab, setTab] = useState<Tab>(props.dataRoot ? 'measurement' : 'files')
  const [paths, setPaths] = useState<string[] | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [savedNames, setSavedNames] = useState<string[] | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    if (!dataRoot) return
    setPaths(null)
    setScanError(null)
    // A folder changed again before its scan came back must not show the old one's files.
    let current = true
    callCore('scanFolder', { root: dataRoot, skip: [props.projectDir] }).then(
      (scan) => current && setPaths(scan.paths),
      (cause: unknown) => current && setScanError(errorText(cause)),
    )
    return () => {
      current = false
    }
  }, [dataRoot, props.projectDir])
  const listTemplates = () =>
    callCore('listTemplates', {}).then(
      (saved) => setSavedNames(saved.templates.map((template) => template.name)),
      () => setSavedNames([]),
    )
  useEffect(() => void listTemplates(), [])

  const grouping = useGrouping(paths ?? NO_PATHS, draft)
  const sampleImages = useSampleImages(paths ?? NO_PATHS, draft)
  const problems = useMemo(() => settingsProblems(draft), [draft])
  const moved = dataRoot !== props.dataRoot
  const regroups = moved || changesGrouping(file.settings, draft)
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
  const changed = moved || JSON.stringify(draft) !== JSON.stringify(file.settings)
  const risky = (summary?.removedWithWork.length ?? 0) > 0
  const canSave = changed && blocking.length === 0 && (!regroups || (summary !== null && (!risky || acknowledged)))

  const save = () => {
    if (!regroups) return props.onSave(draft)
    props.onReconfigure({
      patch: { settings: draft, ...renameChannelState(file, renames) },
      ...(moved && dataRoot ? { dataRoot } : {}),
    })
  }

  const noFolder = !dataRoot ? (
    <p className="error">
      The image folder can't be found, so files, samples and channels can't be checked. Choose where the images are
      now on the Files tab.
    </p>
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
        {tab === 'files' && (
          <ImageFolderField
            folder={dataRoot}
            saved={file.dataFolder.absolute}
            files={paths && paths.length}
            onChange={setDataRoot}
          />
        )}
        {(tab === 'files' ? dataRoot !== null : tab === 'samples' || tab === 'channels') &&
          (noFolder ??
            (tab === 'files' ? (
              <FilesStep settings={draft} paths={paths ?? []} grouping={grouping} onChange={setDraft} />
            ) : tab === 'samples' ? (
              <SamplesStep settings={draft} images={sampleImages} onUpdate={setDraft} />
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
              {moved
                ? 'Using the images in the new folder reloads the project.'
                : 'Changing files, samples or channels reloads the project.'}
              {summary &&
                (props.images.length === 0
                  ? ` It opens with ${summary.added.length} images; outlines and progress come back for images with the same names.`
                  : ` ${summary.kept} of ${props.images.length} images keep their names` +
                    (summary.added.length > 0 ? `, ${summary.added.length} are new` : '') +
                    '.')}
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
