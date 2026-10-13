import { useMemo, useState } from 'react'
import type { GroupingIssue, IgnoredFile } from '../../core/grouping/groupFiles'
import { addRule, skipRules } from '../../core/settings/fileFilters'
import { patternGroupNames, type Settings } from '../../core/settings/schema'
import { FileRules } from './FileRules'
import type { Grouping } from './useGrouping'

const MAX_ROWS = 300
const MAX_ISSUES_PER_KIND = 8
const MAX_IGNORED = 50

const IGNORED_REASONS: Record<IgnoredFile['reason'], string> = {
  extension: 'not one of the file types',
  'not-included': 'matches no "Only files matching" rule',
  excluded: 'matches a "Skip files matching" rule',
}

const ISSUE_TITLES: Record<GroupingIssue['kind'], string> = {
  unmatched: "Files the pattern doesn't match",
  'unknown-channel': 'Channel text no channel rule recognises',
  'duplicate-channel': 'Images with two files for one channel',
  incomplete: 'Images missing a required channel',
  'conflicting-field': 'Fields that differ between files of one image',
  'duplicate-name': 'Image names used more than once',
}

function describeIssue(issue: GroupingIssue): string {
  switch (issue.kind) {
    case 'unmatched':
      return issue.path
    case 'unknown-channel':
      return `${issue.path} (“${issue.rawChannel}”)`
    case 'duplicate-channel':
      return `${issue.image} · ${issue.channel}: ${issue.paths.join(', ')}`
    case 'incomplete':
      return `${issue.image}: missing ${issue.missing.join(', ')}`
    case 'conflicting-field':
      return `${issue.image} · ${issue.field}: ${issue.values.join(' / ')}`
    case 'duplicate-name':
      // Names differing only in case (or in characters a file name can't
      // hold) still share one file.
      return new Set(issue.names).size === 1
        ? `${issue.names[0]} (${issue.names.length} images)`
        : `${issue.names.join(', ')} (one file name)`
  }
}

/** A ready-made request for an AI assistant, built from real file names. */
function aiPrompt(paths: string[], matchOn: Settings['inputs']['matchOn']): string {
  const step = Math.max(1, Math.floor(paths.length / 12))
  const sample = paths.filter((_, index) => index % step === 0).slice(0, 12)
  const subject = matchOn === 'filename' ? 'file names' : 'file paths (relative to the data folder)'
  return [
    `I have microscopy image ${subject} like these:`,
    '',
    ...sample.map((path) => (matchOn === 'filename' ? path.split('/').pop() : path)),
    '',
    'Write one JavaScript regular expression with named capture groups that matches each of them.',
    'Use a group named "channel" for the part that tells the channels of one image apart.',
    'Add a named group for every other piece of metadata (for example well, sample, roi, z, patient, treatment).',
    'Files of the same image must differ only in the channel part.',
    'Reply with only the regular expression, without slashes or flags.',
  ].join('\n')
}

export function FilesStep(props: {
  settings: Settings
  paths: string[]
  grouping: Grouping
  onChange: (settings: Settings) => void
}) {
  const { inputs } = props.settings
  const [copied, setCopied] = useState(false)
  const setInputs = (patch: Partial<Settings['inputs']>) =>
    props.onChange({ ...props.settings, inputs: { ...inputs, ...patch } })

  const groups = useMemo(() => {
    try {
      return patternGroupNames(inputs.pattern).filter((name) => name !== 'channel')
    } catch {
      return []
    }
  }, [inputs.pattern])

  const copyPrompt = async () => {
    await navigator.clipboard.writeText(aiPrompt(props.paths, inputs.matchOn))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const toggleKey = (name: string) =>
    setInputs({
      imageKey: inputs.imageKey.includes(name)
        ? inputs.imageKey.filter((key) => key !== name)
        : groups.filter((group) => group === name || inputs.imageKey.includes(group)),
    })

  const result = 'result' in props.grouping ? props.grouping.result : null
  const issuesByKind = new Map<GroupingIssue['kind'], GroupingIssue[]>()
  for (const issue of result?.issues ?? []) {
    issuesByKind.set(issue.kind, [...(issuesByKind.get(issue.kind) ?? []), issue])
  }

  return (
    <div className="files-step">
      <div className="form-grid">
        <label>
          Match against
          <select
            value={inputs.matchOn}
            onChange={(event) => setInputs({ matchOn: event.target.value as Settings['inputs']['matchOn'] })}
          >
            <option value="filename">File name</option>
            <option value="relativePath">Path inside the folder</option>
          </select>
        </label>
        <label className="wide">
          Pattern (regular expression with named groups)
          <span className="row">
            <input
              className="mono"
              value={inputs.pattern}
              spellCheck={false}
              onChange={(event) => setInputs({ pattern: event.target.value })}
            />
            <button onClick={copyPrompt} title="Copies a request with sample file names for ChatGPT or similar">
              {copied ? 'Copied' : 'Copy AI prompt'}
            </button>
          </span>
        </label>
        <label>
          File types
          <input
            value={inputs.extensions.join(', ')}
            onChange={(event) =>
              setInputs({
                extensions: event.target.value
                  .split(',')
                  .map((extension) => extension.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label>
          Image name
          <input
            className="mono"
            value={inputs.imageName ?? ''}
            placeholder={inputs.imageKey.map((key) => `{${key}}`).join('_')}
            onChange={(event) => setInputs({ imageName: event.target.value || undefined })}
          />
        </label>
        <div className="wide">
          <span>Fields that identify one image</span>
          <div className="chips">
            {groups.map((name) => (
              <button
                key={name}
                className={`chip ${inputs.imageKey.includes(name) ? 'selected' : ''}`}
                onClick={() => toggleKey(name)}
              >
                {name}
              </button>
            ))}
            {groups.length === 0 && <span className="muted">The pattern has no named groups yet.</span>}
          </div>
        </div>
      </div>
      <FileRules settings={props.settings} paths={props.paths} onChange={props.onChange} />

      {'error' in props.grouping ? (
        <p className="error">{props.grouping.error}</p>
      ) : (
        result && (
          <>
            <p className="summary">
              {props.paths.length} files · {result.ignored.length} ignored · {result.images.length} images ·{' '}
              {result.images.filter((image) => image.missing.length === 0).length} complete ·{' '}
              {result.issues.length} issues
            </p>
            {[...issuesByKind].map(([kind, issues]) => (
              <details key={kind} className="issue-group">
                <summary>
                  {ISSUE_TITLES[kind]} ({issues.length})
                </summary>
                <ul>
                  {issues.slice(0, MAX_ISSUES_PER_KIND).map((issue, index) => (
                    <li key={index}>
                      <span className="mono">{describeIssue(issue)}</span>
                      {issue.kind === 'unmatched' &&
                        skipRules(issue.path).map(({ label, rule }) => (
                          <button
                            key={rule}
                            type="button"
                            className="chip skip"
                            onClick={() => props.onChange(addRule(props.settings, 'exclude', rule))}
                          >
                            {label}
                          </button>
                        ))}
                    </li>
                  ))}
                  {issues.length > MAX_ISSUES_PER_KIND && (
                    <li className="muted">and {issues.length - MAX_ISSUES_PER_KIND} more</li>
                  )}
                </ul>
              </details>
            ))}
            {result.ignored.length > 0 && (
              <details className="issue-group ignored">
                <summary>Ignored files ({result.ignored.length})</summary>
                <ul>
                  {result.ignored.slice(0, MAX_IGNORED).map((file) => (
                    <li key={file.path}>
                      <span className="mono">{file.path}</span> <span className="muted">{IGNORED_REASONS[file.reason]}</span>
                    </li>
                  ))}
                  {result.ignored.length > MAX_IGNORED && (
                    <li className="muted">and {result.ignored.length - MAX_IGNORED} more</li>
                  )}
                </ul>
              </details>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Image</th>
                    {groups.map((name) => (
                      <th key={name}>{name}</th>
                    ))}
                    <th>Channels</th>
                  </tr>
                </thead>
                <tbody>
                  {result.images.slice(0, MAX_ROWS).map((image) => (
                    <tr key={image.id} className={image.missing.length > 0 ? 'incomplete' : ''}>
                      <td>{image.name}</td>
                      {groups.map((name) => (
                        <td key={name}>{image.fields[name] ?? ''}</td>
                      ))}
                      <td>
                        {image.files.map((file) => file.channel ?? 'from file').join(', ')}
                        {image.missing.length > 0 && (
                          <span className="error"> · missing {image.missing.join(', ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.images.length > MAX_ROWS && (
                <p className="muted">Showing the first {MAX_ROWS} of {result.images.length} images.</p>
              )}
            </div>
          </>
        )
      )}
    </div>
  )
}
