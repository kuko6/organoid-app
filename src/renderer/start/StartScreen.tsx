import { IconFolderOpen, IconFolderPlus, IconSettings, IconX } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { DEFAULT_PROJECT_FOLDER } from '../../core/project/constants'
import type { OpenedProject, SavedTemplates } from '../../core/protocol'
import type { RecentProject } from '../../core/project/recents'
import { callCore, chooseFolder, errorText, joinPath } from '../lib/coreClient'
import { donePercent, recentFolder } from './recentProjects'

export function StartScreen(props: {
  onProject: (project: OpenedProject) => void
  /** `saved`: the user's templates, ranked with the built-in ones from the start. */
  onNewProject: (dataRoot: string, paths: string[], saved: SavedTemplates) => void
  /** Opens the app's Settings (theme, colour-blind colours). */
  onSettings: () => void
}) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [home, setHome] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void callCore('listRecent', {}).then(
      (listed) => {
        setRecent(listed.projects)
        setHome(listed.home)
      },
      (cause) => setError(errorText(cause)),
    )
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
      <button className="quiet icon-only start-settings" title="Settings (⌘,)" aria-label="Settings" onClick={props.onSettings}>
        <IconSettings aria-hidden="true" size={18} stroke={1.6} />
      </button>
      <div className="start-column">
        <h1>Organoid</h1>
        <p className="muted start-tagline">Outline and measure objects in your microscopy images.</p>
        <div className="start-actions">
          <button className="primary large" disabled={busy} onClick={newProject}>
            <IconFolderPlus aria-hidden="true" size={16} stroke={1.8} />
            New project from folder…
          </button>
          <button className="large" disabled={busy} onClick={openProject}>
            <IconFolderOpen aria-hidden="true" size={16} stroke={1.8} />
            Open project…
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {recent.length > 0 && (
          <section className="recent">
            <h2>Recent projects</h2>
            <ul className="projects">
              {recent.map((entry) => (
                <li key={entry.projectDir} className="project">
                  <button className="project-open" disabled={busy} onClick={() => openRecent(entry)}>
                    <span className="project-text">
                      <span className="project-name">{entry.name}</span>
                      <span className="project-path" title={entry.dataRoot ?? entry.projectDir}>
                        {recentFolder(entry, home)}
                      </span>
                    </span>
                    <span className="project-progress">
                      {entry.done} / {entry.total} done
                      <span className="progress">
                        <span style={{ width: `${donePercent(entry)}%` }} />
                      </span>
                    </span>
                  </button>
                  <button
                    className="icon project-forget"
                    title="Remove from the list (the project stays on disk)"
                    aria-label={`Remove ${entry.name} from the list`}
                    disabled={busy}
                    onClick={() => forget(entry)}
                  >
                    <IconX aria-hidden="true" size={14} stroke={1.8} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
