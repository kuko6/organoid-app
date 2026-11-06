import { IconFolderOpen, IconFolderPlus, IconSettings, IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import type { ListedProject, OpenedProject, SavedTemplates } from '../../core/protocol'
import { callCore, chooseFolder, errorText, trashProject } from '../lib/coreClient'
import { donePercent, projectProgress, recentFolder, rowRemoval } from './recentProjects'

export function StartScreen(props: {
  onProject: (project: OpenedProject) => void
  /** Opens the wizard. `saved`: the user's templates; `home` shortens paths to ~/… */
  onNewProject: (saved: SavedTemplates, home: string) => void
  /** Opens the app's Settings (theme, colour-blind colours). */
  onSettings: () => void
}) {
  const [projects, setProjects] = useState<ListedProject[]>([])
  const [home, setHome] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void callCore('listProjects', {}).then(
      (listed) => {
        setProjects(listed.projects)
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

  // The wizard asks for the image folder itself, as its first question.
  const newProject = () => run(async () => props.onNewProject(await callCore('listTemplates', {}), home))

  const openProject = () =>
    run(async () => {
      const dir = await chooseFolder('Choose a project folder')
      if (dir) props.onProject(await callCore('openProject', { projectDir: dir }))
    })

  const open = (entry: ListedProject) =>
    run(async () => props.onProject(await callCore('openProject', { projectDir: entry.projectDir })))

  const remove = (entry: ListedProject) =>
    run(async () => {
      if (rowRemoval(entry).kind === 'trash' && !(await trashProject(entry.projectDir, entry.name))) return
      await callCore('forgetRecent', { projectDir: entry.projectDir })
      setProjects((items) => items.filter((item) => item.projectDir !== entry.projectDir))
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
            New project…
          </button>
          <button className="large" disabled={busy} onClick={openProject}>
            <IconFolderOpen aria-hidden="true" size={16} stroke={1.8} />
            Open project…
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {projects.length > 0 && (
          <section className="recent">
            <h2>Projects</h2>
            <ul className="projects">
              {projects.map((entry) => {
                const progress = projectProgress(entry)
                const removal = rowRemoval(entry)
                const RemoveIcon = removal.kind === 'trash' ? IconTrash : IconX
                return (
                  <li key={entry.projectDir} className="project">
                    <button
                      className="project-open"
                      disabled={busy || entry.missing}
                      title={entry.missing ? `The project can't be found at ${entry.projectDir}` : undefined}
                      onClick={() => open(entry)}
                    >
                      <span className="project-text">
                        <span className="project-name">{entry.name}</span>
                        {entry.missing ? (
                          <span className="project-path project-missing">
                            Can't be found: moved, deleted, or on a drive that isn't connected
                          </span>
                        ) : (
                          <span className="project-path" title={entry.dataRoot ?? entry.projectDir}>
                            {recentFolder(entry, home)}
                          </span>
                        )}
                      </span>
                      {progress && (
                        <span className="project-progress">
                          {progress.done} / {progress.total} done
                          <span className="progress">
                            <span style={{ width: `${donePercent(progress)}%` }} />
                          </span>
                        </span>
                      )}
                    </button>
                    <button
                      className="icon project-forget"
                      title={removal.title}
                      aria-label={removal.label}
                      disabled={busy}
                      onClick={() => remove(entry)}
                    >
                      <RemoveIcon aria-hidden="true" size={14} stroke={1.8} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
