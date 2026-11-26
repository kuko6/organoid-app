import { useEffect, useMemo, useRef, useState } from 'react'
import type { CoreMethods, OpenedProject } from '../../core/protocol'
import { hasPrompts } from '../../core/segmentation/prompts'
import { settingsFields } from '../../core/settings/columns'
import { segmentationSlots, setGroupBy, setSegmentationInput } from '../../core/settings/edit'
import { cachedLoader } from '../../core/util/promiseCache'
import { stepBrushSize, type BrushSize } from '../annotations/brushSize'
import { useAnnotationSessions } from '../annotations/useAnnotationSessions'
import { useAnnotationTools, type AnnotationTool } from '../annotations/useAnnotationTools'
import { useImageAnnotations } from '../annotations/useImageAnnotations'
import { useOutlineAll } from '../annotations/useOutlineAll'
import { usePromptSegmentation } from '../annotations/usePromptSegmentation'
import { hexToRgb, rgbToCss } from '../lib/color'
import { useKeyboardCommands } from '../lib/commands'
import { callCore } from '../lib/coreClient'
import { usePreferences } from '../preferences/usePreferences'
import { ImageViewer, type ChannelLayer, type ImageViewerHandle } from '../viewer/ImageViewer'
import { patchChannel, resolveChannels, soloChannel, type ChannelPatch } from './channelDisplay'
import { ChannelList } from './ChannelList'
import { Dock } from './Dock'
import { stageHint, type DockSituation, type HintPart } from './dockState'
import { StageHint } from './StageHint'
import { groupImages, neighbour, nextUnfinished, setDone } from './imageGroups'
import { ImageRail } from './ImageRail'
import { OutlineAllControl } from './OutlineAllControl'
import { saveProblem } from './saveProblem'
import { MeasurementsPanel } from '../measurement/MeasurementsPanel'
import { ThresholdPanel } from '../measurement/ThresholdPanel'
import { useObjectLabelLayer } from '../annotations/useObjectLabelLayer'
import { useOutlineLook } from '../annotations/useOutlineLook'
import { ProjectSettingsDialog } from '../settings/ProjectSettingsDialog'
import { useMeasurementPanel } from '../measurement/useMeasurementPanel'
import { useProjectExport } from './useProjectExport'
import { useLoadedImage } from './useLoadedImage'
import { useProjectFile } from './useProjectFile'
import { Topbar } from './Topbar'
import { workspaceCommands } from './workspaceCommands'

/** What the project settings dialog saves by reopening the project: the new settings and, when the images moved, their folder. */
export type ReconfigureRequest = Omit<CoreMethods['reconfigureProject']['params'], 'projectDir'>

/** One open project: image rail, viewer, channel list and the tool dock. */
export function Workspace(props: {
  project: OpenedProject
  onClose: () => void
  /** The app's own Settings (theme, colours), not the project's. */
  onAppSettings: () => void
  /**
   * Saves settings that group the files differently and reopens the project.
   * The workspace unmounts first, so its pending saves are sent before.
   */
  onReconfigure: (request: ReconfigureRequest) => void
}) {
  const { projectDir, dataRoot, grouping } = props.project
  const { file, update, unsaved: unsavedParts } = useProjectFile(projectDir, props.project.file)
  const viewer = useRef<ImageViewerHandle>(null)
  const imageFilter = useRef<HTMLInputElement>(null)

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

  const projectExport = useProjectExport(projectDir, dataRoot)
  const {
    sessions,
    counts,
    doubtful,
    unsaved: unsavedOutlines,
  } = useAnnotationSessions(projectDir, images, {
    counts: props.project.annotationCounts,
    doubtful: props.project.doubtfulImages,
  })
  const annotations = useImageAnnotations(sessions, dataRoot ? selectedId : null)
  // Tools act only once the shown image and its annotations are the same
  // image (either can arrive first after switching).
  const ready = image !== null && annotations.imageId === image.id ? annotations : null
  const annotationDocument = ready?.document ?? null
  const objectClass = file.settings.segmentation.classes[0]
  const [tool, setTool] = useState<AnnotationTool>('edit')
  const width = image?.width
  const height = image?.height
  const imageSize = useMemo(
    () => (width !== undefined && height !== undefined ? { width, height } : null),
    [width, height],
  )
  // Hiding the outlines (H) is for a look at the image under them: it lasts
  // while the project is open and is never saved.
  const [outlinesHidden, setOutlinesHidden] = useState(false)
  const shownColours = useMemo(() => layers.filter((layer) => layer.visible).map((layer) => layer.color), [layers])
  const outlineLook = useOutlineLook(shownColours, outlinesHidden)
  const { hints, brushSize, update: updatePreferences } = usePreferences()
  const setBrushSize = (size: BrushSize) => updatePreferences({ brushSize: size })
  const tools = useAnnotationTools({
    document: annotationDocument,
    state: ready?.state ?? null,
    tool,
    imageKey: selectedId,
    image: imageSize,
    objectClass,
    overlap: file.settings.segmentation.overlap,
    look: outlineLook,
    brushSize,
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
  // Outline all images has its own channels: switching the dock's, even mid-run, leaves them alone.
  const findInputs = file.settings.segmentation.find.inputs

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
    promptDragging: tools.promptDragging,
    draft: ready?.state?.draft ?? null,
    segmentOn: file.settings.segmentation.segmentOn,
    onResult: tools.showPromptResult,
  })

  // Outline all images: the images not done and without objects, in rail order.
  const outlineAll = useOutlineAll({
    projectDir,
    sessions,
    images: order,
    statuses: file.statuses,
    counts,
    className: objectClass,
    inputs: findInputs,
    available: dataRoot !== null && images.length > 0 && segmentationSlots(file.settings).every((slot) => findInputs[slot]),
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
  // Object numbers show with the Measurements panel, numbered like its rows.
  const labelLayers = useObjectLabelLayer(
    ready?.state?.objects ?? null,
    tools.selectedId,
    measurements.toggles.measurements.open,
    outlineLook,
  )
  // The threshold highlight sits under the annotation layers, the numbers over them.
  const overlay = annotationDocument
    ? { ...tools.overlay, layers: [...measurements.layers, ...tools.overlay.layers, ...labelLayers] }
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

  const undo = () => (annotationDocument?.getSnapshot().canUndo ? (annotationDocument.undo(), true) : false)
  const redo = () => (annotationDocument?.getSnapshot().canRedo ? (annotationDocument.redo(), true) : false)
  const dockSituation: DockSituation = {
    tool,
    ready: annotationDocument !== null,
    hasClicks: hasPrompts(tools.prompts),
    outlining: segmentation.busy,
    outlineOnClick: file.settings.segmentation.segmentOn === 'prompt',
    hasDraft: Boolean(ready?.state?.draft),
    drawingPoints: tools.drawingPoints,
    objects: ready?.state?.objects.length ?? 0,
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
    resizeBrush: (step) => {
      if (tool !== 'brush') return false
      setBrushSize(stepBrushSize(brushSize, step))
      return true
    },
    segment: segmentation.segment,
    commit: tools.commitDraft,
    doneAndNext,
    toggleDone: () => {
      if (selected) setImageDone(selected.name, file.statuses[selected.name] !== 'done')
    },
    cancel: tools.cancel,
    removeLast: tools.removeLast,
    finishOutline: tools.finishOutline,
    undo,
    redo,
    togglePanel: (panel) => measurements.toggles[panel].toggle(),
    toggleOutlines: () => setOutlinesHidden((hidden) => !hidden),
    exportAll: projectExport.exportAll,
    focusImageFilter: () => imageFilter.current?.select(),
    exportImage: () => {
      if (selectedId) projectExport.exportImage(selectedId)
    },
  })
  useKeyboardCommands(settingsOpen ? [] : commands)

  return (
    <main className="workspace">
      <Topbar
        projectName={file.name}
        imageName={selected?.name ?? null}
        fields={selected?.fields ?? null}
        onProjects={props.onClose}
        onStep={step}
        saveProblem={saveProblem(images, unsavedOutlines, unsavedParts)}
        panels={measurements.toggles}
        scopeDescription={measurements.scopeDescription}
        onSettings={() => setSettingsOpen(true)}
        onAppSettings={props.onAppSettings}
        export={projectExport}
      />

      <ImageRail
        images={images}
        groups={groups}
        groupBy={groupBy}
        fields={settingsFields(file.settings)}
        onGroupBy={(field) => update((current) => ({ settings: setGroupBy(current.settings, field) }))}
        filterRef={imageFilter}
        statuses={file.statuses}
        counts={counts}
        doubtful={doubtful}
        selectedId={selectedId}
        onSelect={select}
        onSetDone={setImageDone}
      >
        <OutlineAllControl outlineAll={outlineAll} />
      </ImageRail>

      <section className="stage">
        <ImageViewer ref={viewer} image={image} channels={layers} overlay={overlay} />
        <StageMessage
          error={
            !dataRoot
              ? `The image folder can't be found (${file.dataFolder.absolute}).`
              : images.length === 0
                ? "No images matched this project's settings."
                : (imageError ?? annotations.error ?? segmentation.error)
          }
          status={loading ? 'Loading…' : segmentation.busy ? 'Outlining…' : segmentation.notice}
          hint={image && hints ? stageHint(dockSituation) : null}
          action={dataRoot ? null : { label: 'Find the images…', onClick: () => setSettingsOpen(true) }}
        />
        {image && measurements.open && (
          // Thresholds above Measurements, in one column at the top left.
          <div className="stage-panels">
            {measurements.thresholds && (
              <ThresholdPanel
                editor={measurements.thresholds}
                error={measurements.measurementError}
                onClose={measurements.toggles.thresholds.toggle}
              />
            )}
            {measurements.measurements && (
              <MeasurementsPanel {...measurements.measurements} onClose={measurements.toggles.measurements.toggle} />
            )}
          </div>
        )}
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
        {image && (
          <ChannelList
            channels={channels}
            planes={image.channels}
            onToggle={toggleChannel}
            onChange={changeChannel}
            outlines={{
              shown: !outlinesHidden,
              colour: rgbToCss(outlineLook.colour),
              filled: outlineLook.filled,
              onToggle: () => setOutlinesHidden((hidden) => !hidden),
            }}
          />
        )}
        {image && (
          <Dock
            tool={tool}
            onToolChange={setTool}
            situation={dockSituation}
            onOutline={segmentation.segment}
            onKeep={tools.commitDraft}
            onDoneAndNext={doneAndNext}
            canUndo={Boolean(ready?.state?.canUndo)}
            canRedo={Boolean(ready?.state?.canRedo)}
            onUndo={undo}
            onRedo={redo}
            modelInputs={{
              inputs: segmentationSlots(file.settings).map((slot) => ({ slot, label: modelInputs[slot] })),
              options: modelInputOptions,
              onChange: setModelInput,
            }}
            brushSize={brushSize}
            onBrushSizeChange={setBrushSize}
          />
        )}
      </section>
    </main>
  )
}

/** The top of the stage says one thing at a time: a problem, else what is happening, else the next step. */
function StageMessage(props: {
  error: string | null
  status: string | null
  hint: HintPart[] | null
  /** A way out of the error, e.g. choosing where moved images are now. */
  action?: { label: string; onClick: () => void } | null
}) {
  if (props.error) {
    return (
      <p className="stage-message error">
        {props.error}
        {props.action && (
          <button type="button" className="small" onClick={props.action.onClick}>
            {props.action.label}
          </button>
        )}
      </p>
    )
  }
  if (props.status) return <p className="stage-message muted">{props.status}</p>
  if (props.hint) return <StageHint parts={props.hint} />
  return null
}
