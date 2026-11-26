import { chooseFolder } from '../lib/coreClient'

/**
 * The project's image folder at the top of the settings' Files tab, with
 * Change… for images that were moved, renamed or copied to another drive.
 * Changing it is part of the dialog's draft: the new folder's files show in
 * every tab, and saving reopens the project there.
 */
export function ImageFolderField(props: {
  /** The folder in use, null while it can't be found. */
  folder: string | null
  /** Where project.json says the images were, named while they can't be found. */
  saved: string
  /** Files read in `folder`, null while reading. */
  files: number | null
  onChange: (folder: string) => void
}) {
  const choose = async () => {
    const folder = await chooseFolder('Choose the folder with the images', {
      message:
        "Choose the folder the project's images are in now. Outlines and progress follow the images by name; your files are never changed.",
      buttonLabel: 'Use these images',
      ...(props.folder ? { defaultPath: props.folder } : {}),
    })
    if (folder) props.onChange(folder)
  }

  return (
    <section className="image-folder">
      <h3>Images</h3>
      {props.folder ? (
        <div className="image-folder-row">
          <span className="location-value mono" title={props.folder}>
            {props.folder}
          </span>
          {props.files !== null && (
            <span className="muted">
              {props.files} {props.files === 1 ? 'file' : 'files'}
            </span>
          )}
          <button type="button" onClick={() => void choose()}>
            Change…
          </button>
        </div>
      ) : (
        <>
          <p className="error">
            The image folder can't be found at <span className="mono">{props.saved}</span>. If the images were moved
            or renamed, choose where they are now.
          </p>
          <div className="image-folder-row">
            <button type="button" className="primary" onClick={() => void choose()}>
              Choose folder…
            </button>
          </div>
        </>
      )}
    </section>
  )
}
