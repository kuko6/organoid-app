import { useState } from 'react'
import type { OpenedProject } from '../core/protocol'
import { StartScreen } from './start/StartScreen'
import { NewProjectWizard } from './wizard/NewProjectWizard'
import { Workspace } from './workspace/Workspace'

type Screen =
  | { kind: 'start' }
  | { kind: 'wizard'; dataRoot: string; paths: string[] }
  | { kind: 'workspace'; project: OpenedProject }

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'start' })
  const open = (project: OpenedProject) => setScreen({ kind: 'workspace', project })
  const home = () => setScreen({ kind: 'start' })

  switch (screen.kind) {
    case 'start':
      return (
        <StartScreen
          onProject={open}
          onNewProject={(dataRoot, paths) => setScreen({ kind: 'wizard', dataRoot, paths })}
        />
      )
    case 'wizard':
      return (
        <NewProjectWizard
          dataRoot={screen.dataRoot}
          paths={screen.paths}
          onCreated={open}
          onCancel={home}
        />
      )
    case 'workspace':
      return <Workspace project={screen.project} onClose={home} />
  }
}
