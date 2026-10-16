import { IconCheck } from '@tabler/icons-react'

export type Step<Id extends string> = { id: Id; label: string }

/**
 * The numbered sections of the new-project wizard and the project settings
 * dialog (design system: Steps). A done step shows a tick and stays
 * clickable; a step not reached yet is disabled.
 */
export function Steps<Id extends string>(props: {
  steps: readonly Step<Id>[]
  current: Id
  done?: (id: Id) => boolean
  reachable?: (id: Id) => boolean
  onSelect: (id: Id) => void
}) {
  return (
    <ol className="steps">
      {props.steps.map(({ id, label }, index) => {
        const current = id === props.current
        const done = !current && (props.done?.(id) ?? false)
        return (
          <li key={id}>
            <button
              type="button"
              className={`step${current ? ' current' : ''}${done ? ' done' : ''}`}
              aria-current={current ? 'step' : undefined}
              disabled={!current && props.reachable ? !props.reachable(id) : false}
              onClick={() => props.onSelect(id)}
            >
              <span className="step-num">{done ? <IconCheck aria-hidden="true" size={12} stroke={2.2} /> : index + 1}</span>
              {label}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
