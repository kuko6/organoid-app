import { IconSettings } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { DEFAULT_PROJECT_FOLDER } from '../../core/project/constants'
import type { OpenedProject, SavedTemplates } from '../../core/protocol'
import type { RecentProject } from '../../core/project/recents'
import { baseName, callCore, chooseFolder, errorText, joinPath } from '../lib/coreClient'

export function StartScreen(props: {
  onProject: (project: OpenedProject) => void
  /** `saved`: the user's templates, ranked with the built-in ones from the start. */
  onNewProject: (dataRoot: string, paths: string[], saved: SavedTemplates) => void
  /** Opens the app's Settings (theme, colour-blind colours). */
  onSettings: () => void
}) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void callCore('listRecent', {}).then(setRecent, (cause) => setError(errorText(cause)))
  }, [])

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

  const newProject = () =>
    run(async () => {
      const root = await chooseFolder('Choose the folder with your images')
      if (!root) return
      // A folder that already has a project opens it instead of starting over.
      try {
        props.onProject(await callCore('openProject', { projectDir: joinPath(root, DEFAULT_PROJECT_FOLDER) }))
        return
      } catch {
        // No project there yet.
      }
      const [{ paths }, saved] = await Promise.all([callCore('scanFolder', { root }), callCore('listTemplates', {})])
      props.onNewProject(root, paths, saved)
    })

  const openProject = () =>
    run(async () => {
      const dir = await chooseFolder('Choose a project folder')
      if (dir) props.onProject(await callCore('openProject', { projectDir: dir }))
    })

  const openRecent = (entry: RecentProject) =>
    run(async () => props.onProject(await callCore('openProject', { projectDir: entry.projectDir })))

  const forget = (entry: RecentProject) =>
    run(async () => {
      await callCore('forgetRecent', { projectDir: entry.projectDir })
      setRecent((items) => items.filter((item) => item.projectDir !== entry.projectDir))
    })

  return (
    <main className="start">
      <header className="start-header">
        <h1>Organoid app</h1>
        <button className="quiet icon-only" title="Settings (⌘,)" aria-label="Settings" onClick={props.onSettings}>
          <IconSettings aria-hidden="true" size={18} stroke={1.6} />
        </button>
      </header>
      <div className="start-actions">
        <button className="primary" disabled={busy} onClick={newProject}>
          New project from folder…
        </button>
        <button disabled={busy} onClick={openProject}>
          Open project…
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {recent.length > 0 && (
        <section className="recent">
          <h2>Recent projects</h2>
          <ul>
            {recent.map((entry) => (
              <li key={entry.projectDir}>
                <button className="recent-open" disabled={busy} onClick={() => openRecent(entry)}>
                  <span className="recent-name">{entry.name}</span>
                  <span className="muted">
                    {entry.done} / {entry.total} done · {baseName(entry.projectDir)}
                  </span>
                </button>
                <button
                  className="icon"
                  title="Remove from the list (the project stays on disk)"
                  disabled={busy}
                  onClick={() => forget(entry)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
