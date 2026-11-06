import type { ListedProject } from '../../core/protocol'
import { Notice } from '../lib/Notice'

/**
 * The wizard's first question: the folder with the images. Once chosen it
 * shows the folder and its file count, with Change…, and lists projects
 * already made from it so people can open one instead of starting again.
 */
export function ImageFolder(props: {
  /** `path` as shown (~/…), `root` in full. */
  folder: { path: string; root: string; files: number } | null
  existing: readonly ListedProject[]
  busy: boolean
  onChoose: () => void
  onOpen: (entry: ListedProject) => void
}) {
  const { folder, existing } = props
  return (
    <section className="wizard-section">
      <h2>Images</h2>
      <p className="muted">
        The folder with the images to outline and measure, subfolders included. The project is saved separately, and
        your files are never changed.
      </p>
      <div className="wizard-folder">
        {folder ? (
          <>
            <span className="location-value mono" title={folder.root}>
              {folder.path}
            </span>
            <span className="muted">
              {folder.files} {folder.files === 1 ? 'file' : 'files'}
            </span>
            <button type="button" disabled={props.busy} onClick={props.onChoose}>
              Change…
            </button>
          </>
        ) : (
          <button type="button" className="primary" disabled={props.busy} onClick={props.onChoose}>
            Choose folder…
          </button>
        )}
      </div>
      {existing.length > 0 && (
        <div className="existing-projects">
          <Notice
            kind="warning"
            title={existing.length === 1 ? 'These images already have a project' : 'These images already have projects'}
          >
            Open one to carry on where you left off, or continue below to make another.
            <ul>
              {existing.map((entry) => (
                <li key={entry.projectDir}>
                  <span>{entry.name}</span>
                  <button type="button" className="small" disabled={props.busy} onClick={() => props.onOpen(entry)}>
                    Open
                  </button>
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
    </section>
  )
}
