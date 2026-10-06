import { useState } from 'react'
import type { ImageGroup } from './imageGroups'

type Statuses = Record<string, 'done'>

/** The image list, grouped by the project's navigator field. */
export function ImageRail(props: {
  groups: ImageGroup[]
  grouped: boolean
  statuses: Statuses
  selectedId: string | null
  onSelect: (id: string) => void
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
              {shown.map((image) => (
                <li key={image.id}>
                  <button
                    className={[
                      'rail-item',
                      image.id === props.selectedId && 'selected',
                      image.missing.length > 0 && 'incomplete',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => props.onSelect(image.id)}
                  >
                    <span className="status">{isDone(image.name) ? '●' : '○'}</span>
                    {image.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </nav>
  )
}
