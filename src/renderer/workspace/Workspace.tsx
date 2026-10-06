import { useEffect, useMemo, useRef, useState } from 'react'
import type { OpenedProject } from '../../core/protocol'
import { hexToRgb } from '../color'
import { DIGIT_CODES, useKeyboardCommands, type Command } from '../commands'
import { callCore } from '../coreClient'
import { ImageViewer, type ChannelLayer, type ImageViewerHandle } from '../viewer/ImageViewer'
import { ChannelBar } from './ChannelBar'
import { patchChannel, resolveChannels, soloChannel, type ChannelPatch } from './channelDisplay'
import { ImageCache } from './imageCache'
import { groupImages, neighbour } from './imageGroups'
import { ImageRail } from './ImageRail'
import { useLoadedImage } from './useLoadedImage'
import { useProjectFile } from './useProjectFile'

/** One open project: image rail, viewer and channel controls. */
export function Workspace(props: { project: OpenedProject; onClose: () => void }) {
  const { projectDir, dataRoot, grouping } = props.project
  const { file, update, saveError } = useProjectFile(projectDir, props.project.file)
  const viewer = useRef<ImageViewerHandle>(null)

  const images = useMemo(() => grouping?.images ?? [], [grouping])
  const groupBy = file.settings.navigator.groupBy
  const groups = useMemo(() => groupImages(images, groupBy), [images, groupBy])
  const order = useMemo(() => groups.flatMap((group) => group.images), [groups])

  const [selectedId, setSelectedId] = useState<string | null>(
    () => (images.find((image) => image.name === file.lastImage) ?? order[0])?.id ?? null,
  )
  const selected = images.find((image) => image.id === selectedId) ?? null

  const cache = useMemo(
    () => new ImageCache((imageId) => callCore('loadImage', { projectDir, imageId })),
    [projectDir],
  )
  const { image, error, loading } = useLoadedImage(cache, dataRoot ? selectedId : null)

  // Decode the neighbours in the background so [ and ] feel instant.
  useEffect(() => {
    if (!image) return
    for (const step of [1, -1]) {
      const next = neighbour(order, image.id, step)
      if (next) cache.prefetch(next.id)
    }
  }, [cache, image, order])

  const channels = useMemo(
    () => (image ? resolveChannels(image, file.settings.channels, file.display) : []),
    [image, file.settings.channels, file.display],
  )
  const layers = useMemo<ChannelLayer[]>(
    () => channels.map(({ color, contrast, visible }) => ({ color: hexToRgb(color), contrast, visible })),
    [channels],
  )

  const select = (id: string) => {
    const target = images.find((candidate) => candidate.id === id)
    if (!target) return
    setSelectedId(id)
    update({ lastImage: target.name })
  }
  const step = (by: number) => {
    const next = neighbour(order, selectedId, by)
    if (next) select(next.id)
  }
  const changeChannel = (label: string, patch: ChannelPatch) =>
    update((current) => ({ display: patchChannel(current.display, label, patch) }))
  const toggleChannel = (index: number) => {
    const channel = channels[index]
    if (channel) changeChannel(channel.label, { visible: !channel.visible })
  }
  const soloChannelAt = (index: number) => {
    if (channels[index]) update((current) => ({ display: soloChannel(current.display, channels, index) }))
  }

  const commands: Command[] = [
    { id: 'image.previous', label: 'Previous image', keys: [{ code: 'BracketLeft' }], run: () => step(-1) },
    { id: 'image.next', label: 'Next image', keys: [{ code: 'BracketRight' }], run: () => step(1) },
    { id: 'view.fit', label: 'Fit image', keys: [{ code: 'Digit0' }], run: () => viewer.current?.fit() },
    ...DIGIT_CODES.flatMap((code, index) => [
      { id: `channel.toggle.${index + 1}`, label: `Toggle channel ${index + 1}`, keys: [{ code }], run: () => toggleChannel(index) },
      { id: `channel.solo.${index + 1}`, label: `Solo channel ${index + 1}`, keys: [{ code, shift: true }], run: () => soloChannelAt(index) },
    ]),
  ]
  useKeyboardCommands(commands)

  const done = images.filter((candidate) => file.statuses[candidate.name] === 'done').length

  return (
    <main className="workspace">
      <header className="topbar">
        <button onClick={props.onClose}>‹ Projects</button>
        <strong>{file.name}</strong>
        <span className="row">
          <button className="icon" title="Previous image ([)" onClick={() => step(-1)}>
            ‹
          </button>
          <span>{selected?.name ?? 'No image'}</span>
          <button className="icon" title="Next image (])" onClick={() => step(1)}>
            ›
          </button>
        </span>
        {selected && <ImageFields fields={selected.fields} />}
        <span className="spacer" />
        {saveError && <span className="error">Not saved: {saveError}</span>}
        <span className="muted">
          {done} / {images.length} done
        </span>
      </header>

      <ImageRail
        groups={groups}
        grouped={Boolean(groupBy)}
        statuses={file.statuses}
        selectedId={selectedId}
        onSelect={select}
      />

      <section className="stage">
        <ImageViewer ref={viewer} image={image} channels={layers} />
        <StageMessage
          message={
            !dataRoot
              ? `The data folder can't be found (${file.dataFolder.absolute}).`
              : images.length === 0
                ? "No images matched this project's settings."
                : error
          }
          loading={loading}
        />
        {image && <ChannelBar channels={channels} onToggle={toggleChannel} onChange={changeChannel} />}
      </section>
    </main>
  )
}

function ImageFields(props: { fields: Record<string, string> }) {
  return (
    <span className="image-fields muted">
      {Object.entries(props.fields).map(([field, value]) => (
        <span key={field}>
          {field} <strong>{value}</strong>
        </span>
      ))}
    </span>
  )
}

function StageMessage(props: { message: string | null; loading: boolean }) {
  if (props.message) return <p className="stage-message error">{props.message}</p>
  if (props.loading) return <p className="stage-message muted">Loading…</p>
  return null
}
