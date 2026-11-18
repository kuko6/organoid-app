import { IconSearch } from '@tabler/icons-react'
import { useState, type ReactNode, type RefObject } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import type { ImageGroup, Statuses } from './imageGroups'
import { emptyRailMessage, isDone, needsCheck, railGroups, railProgress } from './railView'
import { Select } from '../lib/Select'

/**
 * The image list, grouped by the project's navigator field (chosen under
 * the filter, saved with the project), under the project's progress and a
 * filter. Each row shows its status (a filled dot
 * when done, a hollow ring when not; click to toggle), a "!" while an outline
 * Outline all images wasn't sure of waits to be checked, and its object count.
 */
export function ImageRail(props: {
  images: readonly GroupedImage[]
  groups: ImageGroup[]
  /** The navigator's group field; undefined when the project doesn't group. */
  groupBy: string | undefined
  /** The fields the list can be grouped by. */
  fields: readonly string[]
  onGroupBy: (field: string | undefined) => void
  statuses: Statuses
  /** Committed objects per image name. */
  counts: Record<string, number>
  /** Names of images with an outline Outline all images wasn't sure of. */
  doubtful: ReadonlySet<string>
  selectedId: string | null
  onSelect: (id: string) => void
  onSetDone: (name: string, done: boolean) => void
  /** The filter field, so ⌘F can focus it. */
  filterRef: RefObject<HTMLInputElement | null>
  /** Actions on the whole list, under the progress (Outline all images). */
  children?: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [unfinishedOnly, setUnfinishedOnly] = useState(false)
  const filter = { query, unfinishedOnly }
  const groups = railGroups(props.groups, props.groupBy, props.statuses, filter)
  const progress = railProgress(props.images, props.statuses)

  return (
    <nav className="rail" aria-label="Images">
      <div className="rail-head">
        <div className="rail-progress-text">
          <strong>{progress.text}</strong>
          <span className="muted">{progress.percent}%</span>
        </div>
        <div className="progress" role="progressbar" aria-label="Images done" aria-valuenow={progress.percent}>
          <span style={{ width: `${progress.percent}%` }} />
        </div>
        {props.children}
        <label className="search">
          <IconSearch aria-hidden="true" size={14} stroke={1.8} />
          <input
            ref={props.filterRef}
            type="search"
            placeholder="Filter images"
            aria-label="Filter images"
            title="Filter by name or field value (⌘F; Esc clears)"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              // The first Escape clears, the next one hands the keys back to the image.
              if (query) setQuery('')
              else event.currentTarget.blur()
              event.preventDefault()
            }}
          />
        </label>
        <label className="row muted">
          <input type="checkbox" checked={unfinishedOnly} onChange={() => setUnfinishedOnly(!unfinishedOnly)} />
          Unfinished only
        </label>
        {props.fields.length > 0 && (
          <div className="rail-group-by muted">
            Group by
            <Select
              label="Group by"
              small
              value={props.groupBy ?? ''}
              options={[...props.fields.map((field) => ({ value: field, label: field })), { value: '', label: 'Nothing' }]}
              onChange={(field) => props.onGroupBy(field || undefined)}
            />
          </div>
        )}
      </div>
      {groups.length === 0 && <p className="rail-empty muted">{emptyRailMessage(filter)}</p>}
      {groups.map((group) => (
        <section key={group.key}>
          {group.heading && (
            <h3 className="rail-group">
              <span>{group.heading}</span>
              <span>
                {group.done}/{group.total}
              </span>
            </h3>
          )}
          <ul>
            {group.images.map((image) => {
              const done = isDone(props.statuses, image)
              const count = props.counts[image.name] ?? 0
              const check = needsCheck(props.doubtful, props.statuses, image)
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
                    className={`rail-status${done ? ' done' : ''}`}
                    aria-pressed={done}
                    aria-label={done ? 'Done' : 'Not done'}
                    title={done ? 'Done: click to mark as not done' : 'Not done: click to mark as done'}
                    onClick={() => props.onSetDone(image.name, !done)}
                  />
                  <button
                    className="rail-name"
                    title={
                      image.missing.length > 0
                        ? `Missing ${image.missing.length === 1 ? 'channel' : 'channels'}: ${image.missing.join(', ')}`
                        : undefined
                    }
                    onClick={() => props.onSelect(image.id)}
                  >
                    <span className="rail-name-text">{image.name}</span>
                    {check && (
                      <span
                        className="rail-check"
                        role="img"
                        aria-label="Outline to check"
                        title="Outline all images wasn't sure of an outline here. Changing the outline or marking the image done clears this."
                      >
                        !
                      </span>
                    )}
                    {count > 0 && <span className="count">{count}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </nav>
  )
}
