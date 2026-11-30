import { IconPlus, IconX } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import {
  addChannelFor,
  removeChannel,
  renameChannel,
  segmentationSlots,
  setFindInput,
  setSegmentationInput,
} from '../../core/settings/edit'
import { patternGroupNames, type ChannelSettings, type Settings } from '../../core/settings/schema'
import { count } from '../lib/words'
import { ColourField } from '../lib/ColourField'
import { NumberField } from '../lib/NumberField'
import { channelFileCounts, seenChannelTexts } from './channelsView'
import {
  compareChoices,
  COMPARE_HINT,
  FIND_INPUT_HINT,
  FIND_OBJECTS,
  minAreaHint,
  minAreaValue,
  OUTLINE_ALL_INTRO,
} from './findOptions'
import { smoothingOptions } from './outlineSmoothing'
import type { Grouping } from './useGrouping'
import { Select } from '../lib/Select'

type SegmentOn = Settings['segmentation']['segmentOn']

/** When Auto-outline runs the model, in the words the dock uses. */
const OUTLINE_WHEN: readonly { value: SegmentOn; name: string; hint: string }[] = [
  {
    value: 'key',
    name: 'When you press Outline',
    hint: 'Clicks collect until you press Outline, so you can place several first.',
  },
  {
    value: 'prompt',
    name: 'After every click',
    hint: 'The outline appears and updates with each click, without pressing Outline.',
  },
]

export function ChannelsStep(props: {
  settings: Settings
  grouping: Grouping
  onChange: (settings: Settings) => void
  /** Told of each rename, so an existing project can move the channel's thresholds and display along. */
  onRename?: (from: string, to: string) => void
}) {
  const { settings } = props
  const modelSlots = segmentationSlots(settings)
  const { find } = settings.segmentation
  const setFind = (patch: Partial<typeof find>) =>
    props.onChange({ ...settings, segmentation: { ...settings.segmentation, find: { ...find, ...patch } } })

  const [colourMenu, setColourMenu] = useState<number | null>(null)

  const result = 'result' in props.grouping ? props.grouping.result : null
  const counts = useMemo(() => (result ? channelFileCounts(result) : null), [result])
  const seen = useMemo(() => (result ? seenChannelTexts(result) : []), [result])
  // Multichannel files name their channels inside; there is nothing to count per rule then.
  const channelInName = useMemo(() => {
    try {
      return patternGroupNames(settings.inputs.pattern).includes('channel')
    } catch {
      return false
    }
  }, [settings.inputs.pattern])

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

  /** A channel's colour, leading its name in a menu (none for "Nothing"). */
  const swatch = (label: string) => {
    const channel = settings.channels.find((candidate) => candidate.label === label)
    return channel && <span className="swatch square" style={{ background: channel.color }} />
  }
  const channelOptions = settings.channels.map((channel) => ({
    value: channel.label,
    label: channel.label,
    lead: swatch(channel.label),
  }))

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
      <section className="wizard-section">
        <h2>Channels</h2>
        <p className="muted">
          Each channel is found by a piece of text in the file name. The name you give it is what you see in the
          workspace and the export.
        </p>
        <div className="table-scroll">
          <table className="channel-rules">
            <thead>
              <tr>
                <th>Colour</th>
                <th>Name</th>
                <th>Text in the file name</th>
                <th title="Images without it are reported as incomplete">Required</th>
                <th title="Measured in the export, with a score and a threshold">Measured</th>
                {channelInName && <th className="num">Found</th>}
                <th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {settings.channels.map((channel, index) => {
                const found = counts?.get(channel.label) ?? 0
                return (
                  <tr key={index}>
                    <td>
                      <ColourField
                        label={channel.label}
                        color={channel.color}
                        onChange={(color) => update(index, { color })}
                        open={colourMenu === index}
                        onOpenChange={(open) => setColourMenu(open ? index : null)}
                        swatchOnly
                      />
                    </td>
                    <td>
                      <input
                        value={channel.label}
                        aria-label={`Name of channel ${index + 1}`}
                        onChange={(event) => rename(index, event.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        className="mono"
                        value={channel.match}
                        spellCheck={false}
                        aria-label={`Text in the file name for ${channel.label}`}
                        onChange={(event) => update(index, { match: event.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={channel.required}
                        aria-label={`${channel.label} is required`}
                        onChange={() => update(index, { required: !channel.required })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={channel.roles.includes('measure')}
                        aria-label={`${channel.label} is measured`}
                        onChange={() => toggleMeasured(index)}
                      />
                    </td>
                    {channelInName && (
                      <td className={`num${found === 0 ? ' muted' : ''}`}>
                        {counts ? (found === 0 ? 'No files' : count(found, 'file')) : ''}
                      </td>
                    )}
                    <td className="row-action">
                      <button
                        type="button"
                        className="icon"
                        title="Remove channel"
                        aria-label={`Remove ${channel.label}`}
                        onClick={() => props.onChange(removeChannel(settings, channel.label))}
                      >
                        <IconX aria-hidden="true" size={14} stroke={1.8} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className="with-icon add-channel"
          onClick={addChannel}
          title="A channel you fill in yourself; channels found in the files can be added from the list below"
        >
          <IconPlus aria-hidden="true" size={14} stroke={1.8} />
          Add channel
        </button>
      </section>

      {modelSlots.length > 0 && (
        <section className="wizard-section">
          <h2>Auto-outline</h2>
          <div className="form-columns">
            {modelSlots.map((slot) => (
              <div key={slot} className="field">
                <span className="field-label">Auto-outline looks at{modelSlots.length > 1 ? ` (${slot})` : ''}</span>
                <Select
                  label={`Auto-outline looks at${modelSlots.length > 1 ? ` (${slot})` : ''}`}
                  value={settings.segmentation.inputs[slot]}
                  placeholder="Choose a channel"
                  options={channelOptions}
                  onChange={(label) => setModelInput(slot, label)}
                />
                <span className="field-hint">
                  The channel the model sees when you click an object. You can switch it in the dock while you work.
                </span>
              </div>
            ))}
            <div className="field">
              <span className="field-label">Outline the object</span>
              <Select
                label="Outline the object"
                value={settings.segmentation.segmentOn}
                options={OUTLINE_WHEN.map((option) => ({ value: option.value, label: option.name }))}
                onChange={(segmentOn) =>
                  props.onChange({ ...settings, segmentation: { ...settings.segmentation, segmentOn } })
                }
              />
              <span className="field-hint">
                {OUTLINE_WHEN.find((option) => option.value === settings.segmentation.segmentOn)?.hint}
              </span>
            </div>
            <div className="field">
              <span className="field-label">Smooth the outline</span>
              <Select
                label="Smooth the outline"
                value={String(settings.segmentation.smoothing)}
                options={smoothingOptions(settings.segmentation.smoothing)}
                onChange={(value) =>
                  props.onChange({ ...settings, segmentation: { ...settings.segmentation, smoothing: Number(value) } })
                }
              />
              <span className="field-hint">
                Rounds off the steps and small bumps of an automatic outline without changing the object's area. The
                strength follows the image size, so one choice suits small and large images. Outlines you already kept
                stay as they are.
              </span>
            </div>
          </div>
        </section>
      )}

      {modelSlots.length > 0 && (
        <section className="wizard-section">
          <h2>Outline all images</h2>
          <p className="muted">{OUTLINE_ALL_INTRO}</p>
          <div className="form-columns">
            {modelSlots.map((slot) => {
              const label = `Outline all images looks at${modelSlots.length > 1 ? ` (${slot})` : ''}`
              return (
                <div key={slot} className="field">
                  <span className="field-label">Looks at{modelSlots.length > 1 ? ` (${slot})` : ''}</span>
                  <Select
                    label={label}
                    value={find.inputs[slot]}
                    placeholder="Choose a channel"
                    options={channelOptions}
                    onChange={(channel) => props.onChange(setFindInput(settings, slot, channel))}
                  />
                  <span className="field-hint">{FIND_INPUT_HINT}</span>
                </div>
              )
            })}
            <div className="field">
              <span className="field-label">Also compares with</span>
              <Select
                label="Outline all images also compares with"
                value={find.compare ?? ''}
                options={compareChoices(
                  settings.channels.map((channel) => channel.label),
                  Object.values(find.inputs),
                ).map((choice) => ({ ...choice, lead: swatch(choice.value) }))}
                onChange={(compare) => setFind({ compare: compare || null })}
              />
              <span className="field-hint">{COMPARE_HINT}</span>
            </div>
            <div className="field">
              <span className="field-label">Finds</span>
              <Select
                label="Outline all images finds"
                value={find.objects}
                options={FIND_OBJECTS.map((option) => ({ value: option.value, label: option.name }))}
                onChange={(objects) => setFind({ objects })}
              />
              <span className="field-hint">{FIND_OBJECTS.find((option) => option.value === find.objects)?.hint}</span>
            </div>
            <div className="field">
              <span className="field-label">Ignore objects smaller than</span>
              <span className="row">
                <NumberField
                  value={find.minArea}
                  title="Area in pixels, as the area column counts it"
                  onCommit={(value) => {
                    const minArea = minAreaValue(value)
                    if (minArea === null) return false
                    setFind({ minArea })
                    return true
                  }}
                />
                pixels
              </span>
              <span className="field-hint">{minAreaHint(find.minArea)}</span>
            </div>
          </div>
        </section>
      )}

      {seen.length > 0 && (
        <section className="wizard-section">
          <h2>Channel text found in the files</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Text in the file names</th>
                  <th>Becomes</th>
                  <th className="num">Files</th>
                </tr>
              </thead>
              <tbody>
                {seen.map(({ text, label, files }) => {
                  const channel = settings.channels.find((candidate) => candidate.label === label)
                  return (
                    <tr key={text}>
                      <td className="mono">{text}</td>
                      <td>
                        {label !== null ? (
                          <span className="channel-name">
                            <span className="swatch" style={{ background: channel?.color }} />
                            {label}
                          </span>
                        ) : (
                          <span className="row">
                            <span className="error">Not recognised</span>
                            <button
                              type="button"
                              className="small"
                              onClick={() => props.onChange(addChannelFor(settings, text))}
                            >
                              Add as a channel
                            </button>
                          </span>
                        )}
                      </td>
                      <td className="num">{count(files, 'file')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
