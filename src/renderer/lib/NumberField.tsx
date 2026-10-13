import { useEffect, useState } from 'react'

/**
 * A number input that commits on Enter or blur. Typing passes through invalid
 * intermediate values (a high bound briefly below the low one), which a
 * controlled input would reject keystroke by keystroke. `onCommit` returns
 * false to reject a value; with `onClear`, emptying the field clears it.
 */
export function NumberField(props: {
  value: number | undefined
  onCommit: (value: number) => boolean
  onClear?: () => void
  placeholder?: string
  title?: string
}) {
  const shown = props.value === undefined ? '' : String(props.value)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])

  const commit = () => {
    if (text.trim() === '' && props.onClear) return props.onClear()
    const value = Number(text)
    if (text.trim() === '' || !Number.isFinite(value) || !props.onCommit(value)) setText(shown)
  }

  return (
    <input
      inputMode="decimal"
      value={text}
      placeholder={props.placeholder}
      title={props.title}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
      }}
    />
  )
}
