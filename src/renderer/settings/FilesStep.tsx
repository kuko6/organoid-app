import { IconCheck, IconCopy } from '@tabler/icons-react'
import { useMemo, useRef, useState } from 'react'
import type { GroupingIssue, IgnoredFile } from '../../core/grouping/groupFiles'
import { fieldsOf, removeChannel, setPattern } from '../../core/settings/edit'
import { addRule, skipRules } from '../../core/settings/fileFilters'
import { patternGroupNames, type Settings } from '../../core/settings/schema'
import { count, listText } from '../lib/words'
import { Notice } from '../lib/Notice'
import { Fold } from './Fold'
import { FileRules } from './FileRules'
import { absentChannels, groupingNotice, imageNameExample, needsPattern, readingSummary } from './filesView'
import type { Grouping } from './useGrouping'
import { Select } from '../lib/Select'

/** Image rows shown until "and N more" is clicked, and at most after. */
const PREVIEW_ROWS = 3
const MAX_ROWS = 300
const MAX_ISSUES_PER_KIND = 8
const MAX_IGNORED = 50

const IGNORED_REASONS: Record<IgnoredFile['reason'], string> = {
  extension: 'not one of the file types',
  'not-included': 'matches no "Only files matching" rule',
  excluded: 'matches a "Skip files matching" rule',
  'left-out': 'left out in the Samples step',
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
      return `${issue.image} (${issue.channel}): ${issue.paths.join(', ')}`
    case 'incomplete':
      return `${issue.image}: missing ${issue.missing.join(', ')}`
    case 'conflicting-field':
      return `${issue.image} (${issue.field}): ${issue.values.join(' / ')}`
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
    'Add a named group for every other part that tells images apart (for example well, roi, z, time).',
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
  const [allRows, setAllRows] = useState(false)
  // Open when the starting point doesn't read the files; otherwise the pattern stays out of the way.
  const [openReading] = useState(() => needsPattern(props.grouping))
  const setInputs = (patch: Partial<Settings['inputs']>) =>
    props.onChange({ ...props.settings, inputs: { ...inputs, ...patch } })
  // The fields of the last pattern that could be read, so a group's name typed
  // over letter by letter is still followed as a rename.
  const lastFields = useRef(fieldsOf(inputs.pattern) ?? [])
  const changePattern = (pattern: string) => {
    const before = fieldsOf(inputs.pattern) ?? lastFields.current
    lastFields.current = fieldsOf(pattern) ?? before
    props.onChange(setPattern(props.settings, pattern, before))
  }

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

  // Rebuilt from the pattern's fields, so a key the pattern no longer has goes too.
  const toggleKey = (name: string) =>
    setInputs({
      imageKey: groups.filter((group) => (group === name ? !inputs.imageKey.includes(name) : inputs.imageKey.includes(group))),
    })

  const result = 'result' in props.grouping ? props.grouping.result : null
  const issuesByKind = new Map<GroupingIssue['kind'], GroupingIssue[]>()
  for (const issue of result?.issues ?? []) {
    issuesByKind.set(issue.kind, [...(issuesByKind.get(issue.kind) ?? []), issue])
  }

  const notice = result && groupingNotice(result)
  const absent = result ? absentChannels(result, props.settings) : []
  const example = imageNameExample(props.settings, result?.images[0])
  const rules = inputs.include.length + inputs.exclude.length
  const rows = result ? result.images.slice(0, allRows ? MAX_ROWS : PREVIEW_ROWS) : []
  const hidden = result ? result.images.length - rows.length : 0

  return (
    <div className="files-step">
      <Fold title="How file names are read" text={readingSummary(props.settings)} defaultOpen={openReading}>
        <div className="form-columns">
          <div className="field">
            <span className="field-label">Match against</span>
            <Select
              label="Match against"
              value={inputs.matchOn}
              options={[
                { value: 'filename', label: 'File name' },
                { value: 'relativePath', label: 'Path inside the folder' },
              ]}
              onChange={(matchOn) => setInputs({ matchOn })}
            />
          </div>
          <div className="field wide">
            <label className="field-label" htmlFor="files-pattern">
              File name pattern
            </label>
            <div className="input-row">
              {/* A textarea so long patterns wrap; it stays one line of text. */}
              <textarea
                id="files-pattern"
                className="mono"
                rows={2}
                value={inputs.pattern}
                spellCheck={false}
                onChange={(event) => changePattern(event.target.value.replace(/[\r\n]/g, ''))}
                onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
              />
              <button
                type="button"
                className="with-icon"
                onClick={copyPrompt}
                title="Copies a request with sample file names for ChatGPT or similar"
              >
                {copied ? (
                  <IconCheck aria-hidden="true" size={15} stroke={1.8} />
                ) : (
                  <IconCopy aria-hidden="true" size={15} stroke={1.8} />
                )}
                {copied ? 'Copied' : 'Copy AI prompt'}
              </button>
            </div>
            <span className="field-hint">Named groups become fields; the channel group tells one image's files apart.</span>
          </div>
          <label className="field">
            <span className="field-label">File types</span>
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
          <label className="field">
            <span className="field-label">Image name</span>
            <input
              className="mono"
              value={inputs.imageName ?? ''}
              placeholder={inputs.imageKey.map((key) => `{${key}}`).join('_')}
              onChange={(event) => setInputs({ imageName: event.target.value || undefined })}
            />
            {example && <span className="field-hint">{example}</span>}
          </label>
          <div className="field">
            <span className="field-label">Fields that identify one image</span>
            <div className="chips">
              {groups.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip ${inputs.imageKey.includes(name) ? 'selected' : ''}`}
                  aria-pressed={inputs.imageKey.includes(name)}
                  onClick={() => toggleKey(name)}
                >
                  {name}
                </button>
              ))}
              {groups.length === 0 && <span className="muted">The pattern has no named groups yet.</span>}
            </div>
          </div>
        </div>
      </Fold>

      <Fold
        title="Skip or keep files"
        text={rules > 0 ? `${count(rules, 'rule')} on the file path` : 'Rules on the file path, for example to skip a folder'}
        defaultOpen={rules > 0}
      >
        <FileRules settings={props.settings} paths={props.paths} onChange={props.onChange} />
      </Fold>

      {'error' in props.grouping ? (
        <Notice kind="error" title="The pattern can't be read">
          {props.grouping.error}
        </Notice>
      ) : (
        result &&
        notice && (
          <div className="files-result">
            <Notice kind={notice.kind} title={notice.title}>
              {notice.text}
            </Notice>
            {absent.length > 0 && (
              <Notice kind="warning" title={`No file has ${listText(absent)}`}>
                {absent.length === 1 ? 'Its files are' : 'Their files are'} skipped or not in this folder, so every image
                counts as missing {absent.length === 1 ? 'it' : 'them'}.{' '}
                <button
                  type="button"
                  className="link"
                  onClick={() => props.onChange(absent.reduce(removeChannel, props.settings))}
                >
                  Remove {listText(absent)} from the channels
                </button>
              </Notice>
            )}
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
                <summary>Skipped files ({result.ignored.length})</summary>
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
            {result.images.length > 0 && (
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
                    {rows.map((image) => (
                      <tr key={image.id} className={image.missing.length > 0 ? 'incomplete' : ''}>
                        <td>{image.name}</td>
                        {groups.map((name) => (
                          <td key={name}>{image.fields[name] ?? ''}</td>
                        ))}
                        <td>
                          {image.files.map((file) => file.channel ?? 'from file').join(', ')}
                          {image.missing.length > 0 && (
                            <span className="error"> (missing {image.missing.join(', ')})</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {hidden > 0 && (
                    <tfoot>
                      <tr>
                        <td colSpan={groups.length + 2}>
                          {allRows ? (
                            <span className="muted">
                              Showing the first {MAX_ROWS} of {result.images.length} images.
                            </span>
                          ) : (
                            <button type="button" className="link" onClick={() => setAllRows(true)}>
                              and {hidden} more
                            </button>
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        )
      )}
    </div>
  )
}
