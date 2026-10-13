import { IconX } from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { addRule, removeRule, ruleCounts, setRule, type FilterList } from '../../core/settings/fileFilters'
import type { Settings } from '../../core/settings/schema'

const LISTS: { list: FilterList; title: string; note: ReactNode }[] = [
  {
    list: 'include',
    title: 'Only files matching',
    note: (
      <>
        With rules here, only files that include one of them are kept. For example <code>ZProj</code> keeps only
        the files with "ZProj" in their name.
      </>
    ),
  },
  {
    list: 'exclude',
    title: 'Skip files matching',
    note: (
      <>
        Files that include any of them are left out. For example <code>thumbnail</code> skips every file with
        "thumbnail" in its name. A rule starting with <code>^</code> filters the paths that start with it:{' '}
        <code>^raw/</code> skips the folder raw.
      </>
    ),
  },
]

/**
 * The include and exclude rules, each with how many files it matches. A
 * rule is text in the file's path inside the folder (a regular expression).
 */
export function FileRules(props: { settings: Settings; paths: readonly string[]; onChange: (settings: Settings) => void }) {
  return (
    <div className="file-rules">
      {LISTS.map(({ list, title, note }) => (
        <RuleList key={list} {...props} list={list} title={title} note={note} />
      ))}
    </div>
  )
}

function RuleList(props: {
  settings: Settings
  paths: readonly string[]
  onChange: (settings: Settings) => void
  list: FilterList
  title: string
  note: ReactNode
}) {
  const { settings, list, onChange } = props
  const [draft, setDraft] = useState('')
  const counts = ruleCounts(props.paths, settings, list)
  const add = () => {
    onChange(addRule(settings, list, draft.trim()))
    setDraft('')
  }

  return (
    <div className="rule-list">
      <span>{props.title}</span>
      <span className="muted">{props.note}</span>
      {settings.inputs[list].map((rule, index) => (
        <div key={index} className="rule">
          <input
            className="mono"
            value={rule}
            spellCheck={false}
            aria-label={`${props.title}, rule ${index + 1}`}
            onChange={(event) => onChange(setRule(settings, list, index, event.target.value))}
          />
          <RuleCount count={counts[index]} />
          <button type="button" className="icon" aria-label="Remove the rule" onClick={() => onChange(removeRule(settings, list, index))}>
            <IconX aria-hidden="true" size={14} stroke={1.8} />
          </button>
        </div>
      ))}
      <form
        className="rule"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input
          className="mono"
          value={draft}
          spellCheck={false}
          placeholder="Text in the path"
          aria-label={`${props.title}, new rule`}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={draft.trim() === ''}>
          Add
        </button>
      </form>
    </div>
  )
}

function RuleCount(props: { count: number | null }) {
  if (props.count === null) return <span className="muted">Empty, not used</span>
  if (Number.isNaN(props.count)) return <span className="error">Not a valid rule</span>
  return (
    <span className="muted">
      {props.count} {props.count === 1 ? 'file' : 'files'}
    </span>
  )
}
