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
        Keeps only the files that contain one of them, e.g. <code>ZProj</code>.
      </>
    ),
  },
  {
    list: 'exclude',
    title: 'Skip files matching',
    note: (
      <>
        Leaves out the files that contain any of them, e.g. <code>thumbnail</code>; <code>^raw/</code> skips the
        folder raw.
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
    // Label, fields, then the hint below, so both lists' fields line up whatever their hints' length.
    <div className="rule-list">
      <span className="field-label">{props.title}</span>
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
      <span className="field-hint">{props.note}</span>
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
