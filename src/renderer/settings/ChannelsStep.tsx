import { useMemo } from 'react'
import {
  addChannelFor,
  COLOUR_BLIND_CHANNEL_COLORS,
  NEW_CHANNEL_COLORS,
  removeChannel,
  renameChannel,
  segmentationSlots,
  setSegmentationInput,
} from '../../core/settings/edit'
import { usePreferences } from '../preferences/usePreferences'
import type { ChannelSettings, Settings } from '../../core/settings/schema'
import type { Grouping } from './useGrouping'

export function ChannelsStep(props: {
  settings: Settings
  grouping: Grouping
  onChange: (settings: Settings) => void
  /** Told of each rename, so an existing project can move the channel's thresholds and display along. */
  onRename?: (from: string, to: string) => void
}) {
  const { settings } = props
  const modelSlots = segmentationSlots(settings)
  // Channels added from the files get magenta instead of red in colour-blind mode.
  const newChannelColors = usePreferences().colourBlind ? COLOUR_BLIND_CHANNEL_COLORS : NEW_CHANNEL_COLORS

  // Every channel text found in the file names, and what it maps to now.
  const seen = useMemo(() => {
    if (!('result' in props.grouping)) return []
    const counts = new Map<string, { label: string | null; count: number }>()
    for (const file of props.grouping.result.files) {
      if (file.rawChannel === null) continue
      const entry = counts.get(file.rawChannel) ?? { label: file.channel, count: 0 }
      entry.count += 1
      counts.set(file.rawChannel, entry)
    }
    return [...counts].sort((a, b) => b[1].count - a[1].count)
  }, [props.grouping])

  const update = (index: number, patch: Partial<ChannelSettings>) =>
    props.onChange({
      ...settings,
      channels: settings.channels.map((channel, at) => (at === index ? { ...channel, ...patch } : channel)),
    })

  const rename = (index: number, label: string) => {
    const from = settings.channels[index].label
    props.onChange(renameChannel(settings, from, label))
    props.onRename?.(from, label)
  }

  const setModelInput = (slot: string, label: string) => props.onChange(setSegmentationInput(settings, slot, label))

  const toggleMeasured = (index: number) => {
    const channel = settings.channels[index]
    const measured = channel.roles.includes('measure')
    update(index, {
      roles: measured ? channel.roles.filter((role) => role !== 'measure') : [...channel.roles, 'measure'],
    })
  }

  const addChannel = () =>
    props.onChange({
      ...settings,
      channels: [
        ...settings.channels,
        {
          match: '',
          label: `Channel ${settings.channels.length + 1}`,
          color: '#ffffff',
          visible: true,
          required: false,
          roles: [],
        },
      ],
    })

  return (
    <div className="channels-step">
      <table>
        <thead>
          <tr>
            <th>Matches (regex)</th>
            <th>Label</th>
            <th>Colour</th>
            <th>Shown</th>
            <th>Required</th>
            <th>Measured</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {settings.channels.map((channel, index) => (
            <tr key={index}>
              <td>
                <input
                  className="mono"
                  value={channel.match}
                  spellCheck={false}
                  onChange={(event) => update(index, { match: event.target.value })}
                />
              </td>
              <td>
                <input value={channel.label} onChange={(event) => rename(index, event.target.value)} />
              </td>
              <td>
                <input type="color" value={channel.color} onChange={(event) => update(index, { color: event.target.value })} />
              </td>
              <td>
                <input type="checkbox" checked={channel.visible} onChange={() => update(index, { visible: !channel.visible })} />
              </td>
              <td>
                <input type="checkbox" checked={channel.required} onChange={() => update(index, { required: !channel.required })} />
              </td>
              <td>
                <input type="checkbox" checked={channel.roles.includes('measure')} onChange={() => toggleMeasured(index)} />
              </td>
              <td>
                <button
                  className="icon"
                  title="Remove channel"
                  onClick={() => props.onChange(removeChannel(settings, channel.label))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="add-empty" onClick={addChannel} title="A rule you fill in yourself; channels found in the files can be added from the list below">
        Add an empty channel
      </button>

      <div className="form-grid">
        {modelSlots.map((slot) => (
          <label key={slot}>
            Segmentation model input{modelSlots.length > 1 ? ` (${slot})` : ''}
            <select
              value={settings.segmentation.inputs[slot] ?? ''}
              onChange={(event) => setModelInput(slot, event.target.value)}
            >
              <option value="" disabled>
                Choose a channel
              </option>
              {settings.channels.map((channel) => (
                <option key={channel.label} value={channel.label}>
                  {channel.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {seen.length > 0 && (
        <section>
          <h3>Channel text found in the files</h3>
          <ul className="seen-channels">
            {seen.map(([raw, { label, count }]) => (
              <li key={raw}>
                <span className="mono">{raw}</span> → {label ?? <span className="error">not recognised</span>}{' '}
                <span className="muted">({count} files)</span>
                {label === null && (
                  <button type="button" className="add-seen" onClick={() => props.onChange(addChannelFor(settings, raw, newChannelColors))}>
                    Add as a channel
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
