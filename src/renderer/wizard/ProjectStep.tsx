import type { GroupingResult } from '../../core/grouping/groupFiles'
import type { SavedTemplates } from '../../core/protocol'
import type { Settings } from '../../core/settings/schema'
import { callCore, chooseFolder } from '../lib/coreClient'
import { Notice } from '../lib/Notice'
import { Fold } from '../settings/Fold'
import { SaveTemplate } from '../settings/SaveTemplate'
import { imagesText, measurementSummary, readyText } from './wizardSummary'

/**
 * The wizard's last step: the project's name and folder, whether it is ready
 * (or what to fix), and what the earlier steps add up to, each row with a
 * link back to its step.
 */
export function ProjectStep(props: {
  settings: Settings
  result: GroupingResult | null
  name: string
  onName: (name: string) => void
  projectDir: string
  onProjectDir: (dir: string) => void
  /** Problems that keep the project from being created. */
  blocking: readonly string[]
  /** Whether the settings themselves are valid (a template can be saved). */
  valid: boolean
  saved: SavedTemplates
  onSavedChange: (saved: SavedTemplates) => void
  onStep: (step: 'files' | 'channels' | 'measurement') => void
}) {
  const { settings } = props
  const chooseLocation = async () => {
    const dir = await chooseFolder('Choose where to save the project')
    if (dir) props.onProjectDir(dir)
  }

  return (
    <div className="project-step">
      <section className="wizard-section">
        <h2>Project</h2>
        <div className="form-columns">
          <label className="field">
            <span className="field-label">Name</span>
            <input value={props.name} onChange={(event) => props.onName(event.target.value)} />
            {!props.name.trim() && <span className="field-error">The project needs a name.</span>}
          </label>
          <div className="field wide">
            <label className="field-label" htmlFor="project-dir">
              Save the project in
            </label>
            <div className="input-row">
              <input
                id="project-dir"
                className="mono"
                value={props.projectDir}
                spellCheck={false}
                onChange={(event) => props.onProjectDir(event.target.value)}
              />
              <button type="button" onClick={chooseLocation}>
                Choose…
              </button>
            </div>
            <span className="field-hint">
              The project folder holds the settings, thresholds, progress and one outline file per image. Your image
              files are never changed.
            </span>
          </div>
        </div>
      </section>

      <div className="project-summary">
        {props.blocking.length > 0 ? (
          <Notice kind="error" title="Fix these first">
            <ul>
              {props.blocking.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Notice>
        ) : (
          <Notice kind="success" title="Ready to create">
            {readyText(props.result, settings)}
          </Notice>
        )}
        <div className="table-scroll">
          <table className="summary-table">
            <tbody>
              <tr>
                <th scope="row">Images</th>
                <td>{imagesText(props.result)}</td>
                <td className="num">
                  <button type="button" className="link" onClick={() => props.onStep('files')}>
                    Files
                  </button>
                </td>
              </tr>
              <tr>
                <th scope="row">Channels</th>
                <td>
                  <span className="channel-names">
                    {settings.channels.map((channel) => (
                      <span key={channel.label} className="channel-name">
                        <span className="swatch" style={{ background: channel.color }} />
                        {channel.label}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="num">
                  <button type="button" className="link" onClick={() => props.onStep('channels')}>
                    Channels
                  </button>
                </td>
              </tr>
              <tr>
                <th scope="row">Measurement</th>
                <td>{measurementSummary(settings)}</td>
                <td className="num">
                  <button type="button" className="link" onClick={() => props.onStep('measurement')}>
                    Measurement
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <Fold title="Save as a template" text="Start the next project, yours or a colleague's, from these settings">
        <SaveTemplate
          settings={settings}
          savedNames={props.saved.templates.map((template) => template.name)}
          valid={props.valid}
          onSaved={() => void callCore('listTemplates', {}).then(props.onSavedChange)}
        />
      </Fold>
    </div>
  )
}
