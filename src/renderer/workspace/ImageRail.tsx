import { useState } from 'react'
import type { ImageGroup, Statuses } from './imageGroups'

/**
 * The image list, grouped by the project's navigator field. Each row shows
 * its status (● done, ○ not done; click to toggle) and object count.
 */
export function ImageRail(props: {
  groups: ImageGroup[]
  grouped: boolean
  statuses: Statuses
  /** Committed objects per image name. */
  counts: Record<string, number>
  selectedId: string | null
  onSelect: (id: string) => void
  onSetDone: (name: string, done: boolean) => void
}) {
  const [unfinishedOnly, setUnfinishedOnly] = useState(false)
  const isDone = (name: string) => props.statuses[name] === 'done'

  return (
    <nav className="rail">
      <label className="row muted">
        <input type="checkbox" checked={unfinishedOnly} onChange={() => setUnfinishedOnly(!unfinishedOnly)} />
        Unfinished only
      </label>
      {props.groups.map((group) => {
        const shown = unfinishedOnly ? group.images.filter((image) => !isDone(image.name)) : group.images
        if (shown.length === 0) return null
        return (
          <section key={group.key}>
            {props.grouped && (
              <h3>
                {group.key || '(none)'}
                <span className="muted">
                  {group.images.filter((image) => isDone(image.name)).length}/{group.images.length}
                </span>
              </h3>
            )}
            <ul>
              {shown.map((image) => {
                const done = isDone(image.name)
                const count = props.counts[image.name] ?? 0
                return (
                  <li
                    key={image.id}
                    className={[
                      'rail-item',
                      image.id === props.selectedId && 'selected',
                      image.missing.length > 0 && 'incomplete',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      className="rail-status"
                      aria-pressed={done}
                      title={done ? 'Done: click to mark as not done' : 'Not done: click to mark as done'}
                      onClick={() => props.onSetDone(image.name, !done)}
                    >
                      {done ? '●' : '○'}
                    </button>
                    <button className="rail-name" onClick={() => props.onSelect(image.id)}>
                      {image.name}
                      {count > 0 && <span className="count">{count}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </nav>
  )
}
