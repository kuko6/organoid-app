import { useEffect, useMemo, useRef, useState } from 'react'
import type { CoreMethods, OpenedProject } from '../../core/protocol'
import { segmentationSlots, setSegmentationInput } from '../../core/settings/edit'
import { cachedLoader } from '../../core/util/promiseCache'
import { useAnnotationSessions } from '../annotations/useAnnotationSessions'
import { useAnnotationTools, type AnnotationTool } from '../annotations/useAnnotationTools'
import { useImageAnnotations } from '../annotations/useImageAnnotations'
import { usePromptSegmentation } from '../annotations/usePromptSegmentation'
import { hexToRgb } from '../color'
import { useKeyboardCommands } from '../commands'
import { callCore } from '../coreClient'
import { ImageViewer, type ChannelLayer, type ImageViewerHandle } from '../viewer/ImageViewer'
import type { ExportSummary } from './projectExport'
import { patchChannel, resolveChannels, soloChannel, type ChannelPatch } from './channelDisplay'
import { ChannelList } from './ChannelList'
import { Dock } from './Dock'
import { groupImages, neighbour, nextUnfinished, setDone } from './imageGroups'
import { ImageRail } from './ImageRail'
import { MeasurementPanel } from './MeasurementPanel'
import { ProjectSettingsDialog } from './ProjectSettingsDialog'
import { useMeasurementPanel } from './useMeasurementPanel'
import { useProjectExport } from './useProjectExport'
import { useLoadedImage } from './useLoadedImage'
import { useProjectFile } from './useProjectFile'
import { workspaceCommands } from './workspaceCommands'

export type ReconfigurePatch = CoreMethods['reconfigureProject']['params']['patch']

/** One open project: image rail, viewer, channel list and the tool dock. */
export function Workspace(props: {
  project: OpenedProject
  onClose: () => void
  /**
   * Saves settings that group the files differently and reopens the project.
   * The workspace unmounts first, so its pending saves are sent before.
   */
  onReconfigure: (patch: ReconfigurePatch) => void
}) {
  const { projectDir, dataRoot, grouping } = props.project
  const { file, update, saveError } = useProjectFile(projectDir, props.project.file)
  const viewer = useRef<ImageViewerHandle>(null)

  // --- images and navigation ------------------------------------------------

  const images = useMemo(() => grouping?.images ?? [], [grouping])
  const groupBy = file.settings.navigator.groupBy
  const groups = useMemo(() => groupImages(images, groupBy), [images, groupBy])
  const order = useMemo(() => groups.flatMap((group) => group.images), [groups])

  const [selectedId, setSelectedId] = useState<string | null>(
    () => (images.find((image) => image.name === file.lastImage) ?? order[0])?.id ?? null,
  )
  const selected = images.find((image) => image.id === selectedId) ?? null

  const cache = useMemo(
    // The current image plus prefetched neighbours: ~30 MB each for four 2k
    // 16-bit channels.
    () => cachedLoader((imageId) => callCore('loadImage', { projectDir, imageId }), 3),
    [projectDir],
  )
  const { image, error: imageError, loading } = useLoadedImage(cache, dataRoot ? selectedId : null)

  // Decode the neighbours in the background so [ and ] feel instant.
  useEffect(() => {
    if (!image) return
    for (const step of [1, -1]) {
      const next = neighbour(order, image.id, step)
      if (next) cache.prefetch(next.id)
    }
  }, [cache, image, order])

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

  // --- channels -------------------------------------------------------------

  const channels = useMemo(
    () => (image ? resolveChannels(image, file.settings.channels, file.display) : []),
    [image, file.settings.channels, file.display],
  )
  const layers = useMemo<ChannelLayer[]>(
    () => channels.map(({ color, contrast, visible }) => ({ color: hexToRgb(color), contrast, visible })),
    [channels],
  )
  const changeChannel = (label: string, patch: ChannelPatch) =>
    update((current) => ({ display: patchChannel(current.display, label, patch) }))
  const toggleChannel = (index: number) => {
    const channel = channels[index]
    if (channel) changeChannel(channel.label, { visible: !channel.visible })
  }
  const soloChannelAt = (index: number) => {
    if (channels[index]) update((current) => ({ display: soloChannel(current.display, channels, index) }))
  }

  // --- annotations ----------------------------------------------------------

  const projectExport = useProjectExport(projectDir)
  const { sessions, counts, saveError: annotationSaveError } = useAnnotationSessions(
    projectDir,
    images,
    props.project.annotationCounts,
  )
  const annotations = useImageAnnotations(sessions, dataRoot ? selectedId : null)
  // Tools act only once the shown image and its annotations are the same
  // image (either can arrive first after switching).
  const ready = image !== null && annotations.imageId === image.id ? annotations : null
  const annotationDocument = ready?.document ?? null
  const [tool, setTool] = useState<AnnotationTool>('edit')
  const width = image?.width
  const height = image?.height
  const imageSize = useMemo(
    () => (width !== undefined && height !== undefined ? { width, height } : null),
    [width, height],
  )
  const tools = useAnnotationTools({
    document: annotationDocument,
    state: ready?.state ?? null,
    tool,
    imageKey: selectedId,
    image: imageSize,
    classes: file.settings.segmentation.classes,
    overlap: file.settings.segmentation.overlap,
  })

  // The model sees the channels the settings map to its inputs; the dock
  // switches them (saved with the project). Only configured channels qualify.
  const modelInputs = file.settings.segmentation.inputs
  const configuredLabels = new Set(file.settings.channels.map((channel) => channel.label))
  const modelInputOptions = channels
    .filter((channel) => configuredLabels.has(channel.label))
    .map(({ label, color }) => ({ label, color }))
  const setModelInput = (slot: string, label: string) =>
    update((current) => ({ settings: setSegmentationInput(current.settings, slot, label) }))

  const segmentation = usePromptSegmentation({
    projectDir,
    imageId: annotationDocument && image ? image.id : null,
    nextImageId: neighbour(order, selectedId, 1)?.id ?? null,
    active: tool === 'prompt',
    prompts: tools.prompts,
    objects: ready?.state?.objects ?? [],
    objectsRevision: ready?.state?.revision ?? 0,
    inputs: modelInputs,
    promptEdits: tools.promptEdits,
    hasPromptDraft: ready?.state?.draft?.source === 'prompt',
    segmentOn: file.settings.segmentation.segmentOn,
    onResult: tools.showPromptResult,
  })

  const measurements = useMeasurementPanel({
    projectDir,
    file,
    update,
    images,
    image,
    channels,
    objects: ready?.state?.objects ?? null,
    selectedObject: tools.selectedId,
    onSelectObject: tools.select,
  })
  // The threshold highlight sits under the annotation layers.
  const overlay = annotationDocument
    ? { ...tools.overlay, layers: [...measurements.layers, ...tools.overlay.layers] }
    : undefined

  const setImageDone = (name: string, done: boolean) =>
    update((current) => ({ statuses: setDone(current.statuses, name, done) }))
  const doneAndNext = () => {
    if (!annotationDocument || !selected) return
    tools.commitDraft()
    const statuses = setDone(file.statuses, selected.name, true)
    update({ statuses })
    const next = nextUnfinished(order, selected.id, (candidate) => statuses[candidate.name] === 'done')
    if (next) select(next.id)
  }

  // The settings dialog is modal: shortcuts wait until it closes.
  const [settingsOpen, setSettingsOpen] = useState(false)

  const commands = workspaceCommands({
    previousImage: () => step(-1),
    nextImage: () => step(1),
    fit: () => viewer.current?.fit(),
    toggleChannel,
    soloChannel: soloChannelAt,
    setTool,
    segment: segmentation.segment,
    commit: tools.commitDraft,
    doneAndNext,
    toggleDone: () => {
      if (selected) setImageDone(selected.name, file.statuses[selected.name] !== 'done')
    },
    cancel: tools.cancel,
    removeLast: tools.removeLast,
    toggleExcluded: tools.toggleExcluded,
    finishPolygon: tools.finishPolygon,
    undo: () => (annotationDocument?.getSnapshot().canUndo ? (annotationDocument.undo(), true) : false),
    redo: () => (annotationDocument?.getSnapshot().canRedo ? (annotationDocument.redo(), true) : false),
    toggleMeasurements: measurements.toggle,
    exportAll: projectExport.exportAll,
    exportImage: () => {
      if (selectedId) projectExport.exportImage(selectedId)
    },
  })
  useKeyboardCommands(settingsOpen ? [] : commands)

  const done = images.filter((candidate) => file.statuses[candidate.name] === 'done').length
  const problem = saveError ?? annotationSaveError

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
        {problem && <span className="error">Not saved: {problem}</span>}
        <button
          title="Thresholds and this image's scores (M)"
          aria-pressed={measurements.open}
          className={measurements.open ? 'selected' : undefined}
          onClick={measurements.toggle}
        >
          Measurements
        </button>
        <button title="Files, channels, metrics, thresholds and export columns" onClick={() => setSettingsOpen(true)}>
          Settings…
        </button>
        <ExportStatus {...projectExport} />
        <button
          title="Export annotations and measurements (⌘E; this image only: ⇧⌘E)"
          disabled={projectExport.busy}
          onClick={projectExport.exportAll}
        >
          Export…
        </button>
        <span className="muted">
          {done} / {images.length} done
        </span>
      </header>

      <ImageRail
        groups={groups}
        grouped={Boolean(groupBy)}
        statuses={file.statuses}
        counts={counts}
        selectedId={selectedId}
        onSelect={select}
        onSetDone={setImageDone}
      />

      <section className="stage">
        <ImageViewer ref={viewer} image={image} channels={layers} overlay={overlay} />
        <StageMessage
          error={
            !dataRoot
              ? `The data folder can't be found (${file.dataFolder.absolute}).`
              : images.length === 0
                ? "No images matched this project's settings."
                : (imageError ?? annotations.error ?? segmentation.error)
          }
          status={loading ? 'Loading…' : segmentation.busy ? 'Segmenting…' : segmentation.notice}
        />
        {image && measurements.open && <MeasurementPanel {...measurements.panel} onClose={measurements.close} />}
        {settingsOpen && (
          <ProjectSettingsDialog
            file={file}
            dataRoot={dataRoot}
            projectDir={projectDir}
            images={images}
            counts={counts}
            onSave={(settings) => {
              update({ settings })
              setSettingsOpen(false)
            }}
            onReconfigure={props.onReconfigure}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {image && <ChannelList channels={channels} onToggle={toggleChannel} onChange={changeChannel} />}
        {image && (
          <Dock
            tool={tool}
            onToolChange={setTool}
            annotationsReady={annotationDocument !== null}
            hasDraft={Boolean(ready?.state?.draft)}
            onCommit={tools.commitDraft}
            selectionMeasured={tools.selectionMeasured}
            canExclude={file.settings.segmentation.classes.some((each) => !each.measured)}
            onToggleExcluded={tools.toggleExcluded}
            onDoneAndNext={doneAndNext}
            segmentation={
              tool === 'prompt'
                ? {
                    canSegment: segmentation.canSegment && !segmentation.busy,
                    onSegment: segmentation.segment,
                    inputs: segmentationSlots(file.settings).map((slot) => ({ slot, label: modelInputs[slot] })),
                    options: modelInputOptions,
                    onInputChange: setModelInput,
                  }
                : null
            }
          />
        )}
      </section>
    </main>
  )
}

function ExportStatus(props: { busy: boolean; summary: ExportSummary | null; error: string | null }) {
  if (props.busy) return <span className="muted">Exporting…</span>
  if (props.error) return <span className="error">Export failed: {props.error}</span>
  if (!props.summary) return null
  return (
    <span className="muted" title={props.summary.warnings.join('\n')}>
      {props.summary.text}
      {props.summary.warnings.map((warning) => (
        <span key={warning} className="error">
          {' '}
          · {warning}
        </span>
      ))}
    </span>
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

function StageMessage(props: { error: string | null; status: string | null }) {
  if (props.error) return <p className="stage-message error">{props.error}</p>
  if (props.status) return <p className="stage-message muted">{props.status}</p>
  return null
}
