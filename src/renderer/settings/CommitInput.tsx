import { useEffect, useState, type KeyboardEvent } from 'react'

/**
 * A text field that commits once editing ends (Enter or leaving it), not on
 * every keystroke: a field or value renamed letter by letter would rename
 * everything that follows it each time. Esc puts the saved text back.
 */
export function CommitInput(props: {
  value: string
  label: string
  placeholder?: string
  className?: string
  onCommit: (text: string) => void
}) {
  const [draft, setDraft] = useState(props.value)
  useEffect(() => setDraft(props.value), [props.value])

  const commit = () => {
    const text = draft.trim()
    if (text !== props.value) props.onCommit(text)
    else setDraft(props.value)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') {
      // Only the field's own Esc: a dialog around it stays open.
      event.preventDefault()
      event.stopPropagation()
      setDraft(props.value)
    }
  }

  return (
    <input
      className={props.className}
      aria-label={props.label}
      placeholder={props.placeholder}
      value={draft}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  )
}
