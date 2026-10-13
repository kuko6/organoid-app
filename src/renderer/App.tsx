import { useEffect, useState } from 'react'
import type { OpenedProject, SavedTemplates } from '../core/protocol'
import { callCore, errorText } from './lib/coreClient'
import { StartScreen } from './start/StartScreen'
import { NewProjectWizard } from './wizard/NewProjectWizard'
import { Workspace, type ReconfigurePatch } from './workspace/Workspace'

type Screen =
  | { kind: 'start' }
  | { kind: 'wizard'; dataRoot: string; paths: string[]; saved: SavedTemplates }
  | { kind: 'workspace'; project: OpenedProject }
  | { kind: 'reconfiguring'; projectDir: string; patch: ReconfigurePatch }

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'start' })
  const open = (project: OpenedProject) => setScreen({ kind: 'workspace', project })
  const home = () => setScreen({ kind: 'start' })

  switch (screen.kind) {
    case 'start':
      return (
        <StartScreen
          onProject={open}
          onNewProject={(dataRoot, paths, saved) => setScreen({ kind: 'wizard', dataRoot, paths, saved })}
        />
      )
    case 'wizard':
      return (
        <NewProjectWizard
          dataRoot={screen.dataRoot}
          paths={screen.paths}
          saved={screen.saved}
          onCreated={open}
          onCancel={home}
        />
      )
    case 'workspace':
      return (
        <Workspace
          project={screen.project}
          onClose={home}
          onReconfigure={(patch) => setScreen({ kind: 'reconfiguring', projectDir: screen.project.projectDir, patch })}
        />
      )
    case 'reconfiguring':
      return <Reconfiguring projectDir={screen.projectDir} patch={screen.patch} onOpened={open} onCancel={home} />
  }
}

/**
 * Saves new grouping settings and opens the project again. It runs once the
 * workspace has unmounted, so the workspace's last saves reach the core first.
 */
function Reconfiguring(props: {
  projectDir: string
  patch: ReconfigurePatch
  onOpened: (project: OpenedProject) => void
  onCancel: () => void
}) {
  const { projectDir, patch, onOpened } = props
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    callCore('reconfigureProject', { projectDir, patch }).then(onOpened, (cause: unknown) => setError(errorText(cause)))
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
