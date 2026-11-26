import { IconArrowLeft, IconArrowRight, IconPlus } from '@tabler/icons-react'
import { useRef, useState, type DragEvent } from 'react'
import type { GroupedImage } from '../../core/grouping/groupFiles'
import {
  columnName,
  defaultColumnName,
  hiddenColumnIds,
  hideColumn,
  moveColumn,
  patternFields,
  placeColumn,
  renameColumn,
  showColumn,
} from '../../core/settings/columns'
import { toggleMetric } from '../../core/settings/edit'
import { sampleFieldNames } from '../../core/settings/samples'
import type { Metric, Settings } from '../../core/settings/schema'
import { useDismiss } from '../lib/useDismiss'
import { COLUMN_DESCRIPTIONS, METRIC_GROUPS } from './measurementOptions'
import { measurementPreview, type PreviewColumn } from './measurementPreview'

const METRIC_INFO = new Map(METRIC_GROUPS.flatMap((group) => group.metrics).map((info) => [info.metric as string, info]))

/**
 * The measurements table as the export writes it, with example values. A
 * column's header opens its menu (export name, order, removing it) and can
 * be dragged to another place; "Add" offers the columns removed earlier and
 * the measurements not in the table yet.
 */
export function ExportPreview(props: {
  settings: Settings
  image: GroupedImage | undefined
  onChange: (settings: Settings) => void
}) {
  const { settings, onChange } = props
  const [menu, setMenu] = useState<string | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  // Where the dragged column would land: before this header's column, or after it.
  const [drop, setDrop] = useState<{ id: string; side: 'before' | 'after' } | null>(null)
  const preview = measurementPreview(settings, props.image)
  const ids = preview.columns.map((column) => column.id)

  const dragOver = (event: DragEvent<HTMLTableCellElement>, id: string) => {
    if (dragged === null) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const box = event.currentTarget.getBoundingClientRect()
    const side = event.clientX < box.left + box.width / 2 ? 'before' : 'after'
    if (drop?.id !== id || drop.side !== side) setDrop({ id, side })
  }
  const dropColumn = (event: DragEvent<HTMLTableCellElement>) => {
    event.preventDefault()
    if (dragged !== null && drop !== null) {
      const before = drop.side === 'before' ? drop.id : (ids[ids.indexOf(drop.id) + 1] ?? null)
      onChange(placeColumn(settings, dragged, before))
    }
    setDragged(null)
    setDrop(null)
  }
  const fields = patternFields(settings)
  const sampled = sampleFieldNames(settings.samples)
  const metrics = settings.measurement.metrics
  const describe = (id: string) =>
    COLUMN_DESCRIPTIONS[id] ??
    METRIC_INFO.get(id)?.description ??
    (fields.includes(id) ? 'From the file names.' : sampled.includes(id) ? 'From the Samples step.' : '')

  return (
    <div className="table-scroll export-preview">
      <table>
        <thead>
          <tr>
            {preview.columns.map((column, at) => (
              <th
                key={column.id}
                className={[
                  column.numeric ? 'num' : '',
                  column.id === dragged ? 'dragging' : '',
                  drop?.id === column.id ? `drop-${drop.side}` : '',
                ].join(' ')}
                onDragOver={(event) => dragOver(event, column.id)}
                onDrop={dropColumn}
              >
                <ColumnMenu
                  column={column}
                  description={describe(column.id)}
                  open={menu === column.id}
                  onOpenChange={(open) => setMenu(open ? column.id : null)}
                  alignRight={at >= preview.columns.length / 2}
                  first={at === 0}
                  last={at === preview.columns.length - 1}
                  removable={!column.metric || metrics.length > 1}
                  settings={settings}
                  onChange={onChange}
                  onDragStart={() => {
                    setMenu(null)
                    setDragged(column.id)
                  }}
                  onDragEnd={() => {
                    setDragged(null)
                    setDrop(null)
                  }}
                />
              </th>
            ))}
            <th className="add-column">
              <AddColumn
                hidden={hiddenColumnIds(settings).map((id) => ({ id, name: columnName(settings, id), description: describe(id) }))}
                metrics={metrics}
                open={menu === '+'}
                onOpenChange={(open) => setMenu(open ? '+' : null)}
                onShow={(id) => onChange(showColumn(settings, id))}
                onAdd={(metric) => onChange(toggleMetric(settings, metric))}
              />
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, at) => (
                <td key={preview.columns[at].id} className={preview.columns[at].numeric ? 'num' : undefined}>
                  {cell}
                </td>
              ))}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ColumnMenu(props: {
  column: PreviewColumn
  description: string
  open: boolean
  onOpenChange: (open: boolean) => void
  alignRight: boolean
  first: boolean
  last: boolean
  removable: boolean
  settings: Settings
  onChange: (settings: Settings) => void
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const { column, settings, onChange } = props
  const container = useRef<HTMLSpanElement>(null)
  useDismiss(props.open, container, () => props.onOpenChange(false))

  return (
    <span className="column-head" ref={container}>
      <button
        type="button"
        className="column-button"
        aria-haspopup="dialog"
        aria-expanded={props.open}
        title={`${column.name === column.id ? '' : `${column.id}: `}click to rename, move or remove; drag to move`}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', column.id)
          props.onDragStart()
        }}
        onDragEnd={props.onDragEnd}
        onClick={() => props.onOpenChange(!props.open)}
      >
        {column.name}
      </button>
      {props.open && (
        <div className={`popover column-popover${props.alignRight ? ' align-right' : ''}`} role="dialog" aria-label={column.name}>
          <label className="field">
            <span className="field-label">Name in the export</span>
            <input
              autoFocus
              value={settings.export.columns[column.id] ?? ''}
              placeholder={defaultColumnName(column.id)}
              spellCheck={false}
              onChange={(event) => onChange(renameColumn(settings, column.id, event.target.value))}
              onBlur={(event) => onChange(renameColumn(settings, column.id, event.target.value.trim()))}
            />
            {props.description && <span className="field-hint">{props.description}</span>}
          </label>
          <div className="row">
            <button
              type="button"
              className="small with-icon"
              disabled={props.first}
              onClick={() => onChange(moveColumn(settings, column.id, -1))}
            >
              <IconArrowLeft aria-hidden="true" size={13} stroke={1.8} />
              Earlier
            </button>
            <button
              type="button"
              className="small with-icon"
              disabled={props.last}
              onClick={() => onChange(moveColumn(settings, column.id, 1))}
            >
              Later
              <IconArrowRight aria-hidden="true" size={13} stroke={1.8} />
            </button>
            <span className="spacer" />
            <button
              type="button"
              className="small quiet"
              disabled={!props.removable}
              title={props.removable ? 'Leave out of the export; Add brings it back' : 'At least one measurement is needed'}
              onClick={() => {
                onChange(column.metric ? toggleMetric(settings, column.id as Metric) : hideColumn(settings, column.id))
                props.onOpenChange(false)
              }}
            >
              Remove
            </button>
          </div>
        </div>
      )}
    </span>
  )
}

function AddColumn(props: {
  /** Columns removed from the table, shown again by picking them. */
  hidden: readonly { id: string; name: string; description: string }[]
  metrics: readonly Metric[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onShow: (id: string) => void
  onAdd: (metric: Metric) => void
}) {
  const container = useRef<HTMLSpanElement>(null)
  useDismiss(props.open, container, () => props.onOpenChange(false))
  const groups = METRIC_GROUPS.map((group) => ({
    ...group,
    metrics: group.metrics.filter((info) => !props.metrics.includes(info.metric)),
  })).filter((group) => group.metrics.length > 0)
  const nothing = groups.length === 0 && props.hidden.length === 0

  return (
    <span className="column-head" ref={container}>
      <button
        type="button"
        className="column-button add with-icon"
        aria-haspopup="menu"
        aria-expanded={props.open}
        disabled={nothing}
        title={nothing ? 'Every column and measurement is in the table' : 'Add a column or measurement'}
        onClick={() => props.onOpenChange(!props.open)}
      >
        <IconPlus aria-hidden="true" size={14} stroke={1.8} />
        Add
      </button>
      {props.open && (
        <div className="popover add-popover align-right" role="menu" aria-label="Add a column or measurement">
          {props.hidden.length > 0 && (
            <div className="add-group">
              <div className="add-group-name">Removed columns</div>
              {props.hidden.map(({ id, name, description }) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  className="add-item"
                  onClick={() => {
                    props.onShow(id)
                    props.onOpenChange(false)
                  }}
                >
                  <span className="add-item-name">{name}</span>
                  {description && <span className="field-hint">{description}</span>}
                </button>
              ))}
            </div>
          )}
          {groups.map((group) => (
            <div key={group.name} className="add-group">
              <div className="add-group-name">{group.name}</div>
              {group.note && <div className="field-hint">{group.note}</div>}
              {group.metrics.map(({ metric, name, description }) => (
                <button
                  key={metric}
                  type="button"
                  role="menuitem"
                  className="add-item"
                  onClick={() => {
                    props.onAdd(metric)
                    props.onOpenChange(false)
                  }}
                >
                  <span className="add-item-name">{name}</span>
                  <span className="field-hint">{description}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </span>
  )
}
