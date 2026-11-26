import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { OpenedProject, SavedTemplates } from '../core/protocol'
import { callCore, coreStatus, errorText } from './lib/coreClient'
import { AppSettingsDialog } from './preferences/AppSettingsDialog'
import { PreferencesProvider } from './preferences/PreferencesProvider'
import { StartScreen } from './start/StartScreen'
import { NewProjectWizard } from './wizard/NewProjectWizard'
import { Workspace, type ReconfigureRequest } from './workspace/Workspace'

type Screen =
  | { kind: 'start' }
  | { kind: 'wizard'; saved: SavedTemplates; home: string }
  | { kind: 'workspace'; project: OpenedProject }
  | { kind: 'reconfiguring'; projectDir: string; request: ReconfigureRequest }

export function App() {
  const coreStopped = useSyncExternalStore(coreStatus.subscribe, coreStatus.stopped)
  // The app's own Settings, from the app menu (⌘,) or the gear on the start screen and in the top bar.
  const [settingsOpen, setSettingsOpen] = useState(false)
  useEffect(() => window.organoid.onOpenSettings(() => setSettingsOpen(true)), [])
  return (
    <PreferencesProvider>
      <Screens onSettings={() => setSettingsOpen(true)} />
      {settingsOpen && <AppSettingsDialog onClose={() => setSettingsOpen(false)} />}
      {coreStopped && <CoreStopped />}
    </PreferencesProvider>
  )
}

function Screens(props: { onSettings: () => void }) {
  const [screen, setScreen] = useState<Screen>({ kind: 'start' })
  const open = (project: OpenedProject) => setScreen({ kind: 'workspace', project })
  const home = () => setScreen({ kind: 'start' })

  switch (screen.kind) {
    case 'start':
      return (
        <StartScreen
          onProject={open}
          onSettings={props.onSettings}
          onNewProject={(saved, home) => setScreen({ kind: 'wizard', saved, home })}
        />
      )
    case 'wizard':
      return (
        <NewProjectWizard
          saved={screen.saved}
          home={screen.home}
          onProject={open}
          onCancel={home}
        />
      )
    case 'workspace':
      return (
        <Workspace
          project={screen.project}
          onClose={home}
          onAppSettings={props.onSettings}
          onReconfigure={(request) => setScreen({ kind: 'reconfiguring', projectDir: screen.project.projectDir, request })}
        />
      )
    case 'reconfiguring':
      return <Reconfiguring projectDir={screen.projectDir} request={screen.request} onOpened={open} onCancel={home} />
  }
}

/**
 * The core process stopped (a crash): nothing can be loaded or saved any
 * more, and its open projects are gone. A reload starts a new core and goes
 * back to the projects list. Esc doesn't close this; the app is unusable
 * until then.
 */
function CoreStopped() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="core-stopped"
      aria-labelledby="core-stopped-title"
      onCancel={(event) => event.preventDefault()}
    >
      <h2 id="core-stopped-title">The app needs to reload</h2>
      <p>
        Its background process, which reads images, runs segmentation and saves your work, stopped unexpectedly.
        Everything saved before that is safe; the latest edits may not have been saved.
      </p>
      <div className="row">
        <span className="spacer" />
        <button className="primary" autoFocus onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </dialog>
  )
}

/**
 * Saves new grouping settings and opens the project again. It runs once the
 * workspace has unmounted, so the workspace's last saves reach the core first.
 */
function Reconfiguring(props: {
  projectDir: string
  request: ReconfigureRequest
  onOpened: (project: OpenedProject) => void
  onCancel: () => void
}) {
  const { projectDir, request, onOpened } = props
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    callCore('reconfigureProject', { projectDir, ...request }).then(onOpened, (cause: unknown) => setError(errorText(cause)))
    // Once per reload, not on every render (onOpened is a new function each
    // time); the screen is replaced when it finishes.
  }, [])

  const reopen = () => callCore('openProject', { projectDir }).then(onOpened, (cause: unknown) => setError(errorText(cause)))

  return (
    <main className="reloading">
      {error ? (
        <>
          <p className="error">The settings weren't saved: {error}</p>
          <div className="row">
            <button onClick={props.onCancel}>‹ Projects</button>
            <button className="primary" onClick={reopen}>
              Back to the project
            </button>
          </div>
        </>
      ) : (
        <p className="muted">Reloading the project with the new settings…</p>
      )}
    </main>
  )
}
