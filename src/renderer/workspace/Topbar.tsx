import { IconAlertTriangle, IconChartHistogram, IconChevronLeft, IconChevronRight, IconSettings, IconTable } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { keyLabel } from '../lib/commands'
import type { ExportSummary } from './exportSummary'
import { panelToggleTitle, type StagePanel } from './panelToggles'
import { KEYS } from './workspaceCommands'

/** `available` false: the panel has nothing to show for these settings, so its button is left out. */
type PanelToggle = { open: boolean; available?: boolean; toggle: () => void }

/**
 * The workspace's header: back to projects, the project, the open image with
 * previous/next and its fields, the panel toggles, the project actions and
 * the app's own Settings. Saving is silent unless it fails.
 */
export function Topbar(props: {
  projectName: string
  imageName: string | null
  /** The image's fields in the grouping's order. */
  fields: Record<string, string> | null
  onProjects: () => void
  onStep: (by: number) => void
  /** What isn't saved and why (saveProblem.ts); null while everything is. */
  saveProblem: string | null
  panels: Record<StagePanel, PanelToggle>
  /** The open image's threshold scope in words ("patient 5"). */
  scopeDescription: string | null
  onSettings: () => void
  /** The app's Settings (⌘,), as the start screen's gear opens them. */
  onAppSettings: () => void
  export: { busy: boolean; summary: ExportSummary | null; error: string | null; exportAll: () => void }
}) {
  return (
    <header className="topbar">
      <button className="quiet back" onClick={props.onProjects}>
        <IconChevronLeft aria-hidden="true" size={14} stroke={1.8} />
        Projects
      </button>
      <span className="topbar-project">{props.projectName}</span>
      <span className="pager">
        <button className="quiet icon-only" title="Previous image ([)" aria-label="Previous image" onClick={() => props.onStep(-1)}>
          <IconChevronLeft aria-hidden="true" size={18} stroke={1.6} />
        </button>
        <span className="pager-name">{props.imageName ?? 'No image'}</span>
        <button className="quiet icon-only" title="Next image (])" aria-label="Next image" onClick={() => props.onStep(1)}>
          <IconChevronRight aria-hidden="true" size={18} stroke={1.6} />
        </button>
      </span>
      {props.fields && <ImageFields fields={props.fields} />}
      <span className="spacer" />
      <ExportStatus {...props.export} />
      {props.saveProblem && (
        <span
          className="topbar-status error"
          role="alert"
          title="The app keeps trying to save this. If you quit while this shows, these changes are lost."
        >
          <IconAlertTriangle aria-hidden="true" size={14} stroke={1.8} />
          <span className="topbar-status-text">Not saved: {props.saveProblem}</span>
        </span>
      )}
      <span className="topbar-panels" role="group" aria-label="Panels">
        {props.panels.thresholds.available !== false && (
          <PanelButton panel="thresholds" toggle={props.panels.thresholds} scope={props.scopeDescription}>
            <IconChartHistogram aria-hidden="true" size={14} stroke={1.8} />
            Thresholds
          </PanelButton>
        )}
        <PanelButton panel="measurements" toggle={props.panels.measurements} scope={null}>
          <IconTable aria-hidden="true" size={14} stroke={1.8} />
          Measurements
        </PanelButton>
      </span>
      <button title="Files, channels, metrics, thresholds and export columns" onClick={props.onSettings}>
        Project settings…
      </button>
      <button
        className="primary"
        title="Export annotations and measurements (⌘E; this image only: ⇧⌘E)"
        disabled={props.export.busy}
        onClick={props.export.exportAll}
      >
        Export…
      </button>
      <button
        className="quiet icon-only"
        title="App settings: theme, colours and hints (⌘,)"
        aria-label="App settings"
        onClick={props.onAppSettings}
      >
        <IconSettings aria-hidden="true" size={18} stroke={1.6} />
      </button>
    </header>
  )
}

function PanelButton(props: { panel: StagePanel; toggle: PanelToggle; scope: string | null; children: ReactNode }) {
  const { open, toggle } = props.toggle
  return (
    <button
      className="quiet"
      aria-pressed={open}
      title={panelToggleTitle(props.panel, open, keyLabel(KEYS[props.panel]), props.scope)}
      onClick={toggle}
    >
      {props.children}
    </button>
  )
}

function ExportStatus(props: { busy: boolean; summary: ExportSummary | null; error: string | null }) {
  if (props.busy) return <span className="topbar-status">Exporting…</span>
  if (props.error) {
    return (
      <span className="topbar-status error" title={`Export failed: ${props.error}`}>
        <span className="topbar-status-text">Export failed: {props.error}</span>
      </span>
    )
  }
  if (!props.summary) return null
  const { text, warnings, details } = props.summary
  // The bar has room for counts only; the tooltip names every image behind them.
  return (
    <span className="topbar-status" role="status" title={[text, details].filter(Boolean).join('\n')}>
      <span className="topbar-status-text">{text}</span>
      {warnings.length > 0 && (
        <span className="topbar-status-warning">
          <IconAlertTriangle aria-hidden="true" size={14} stroke={1.8} />
          <span className="topbar-status-text">{warnings.join(', ')}</span>
        </span>
      )}
    </span>
  )
}

function ImageFields(props: { fields: Record<string, string> }) {
  return (
    <span className="image-fields">
      {Object.entries(props.fields).map(([field, value]) => (
        <span key={field}>
          {field} <strong>{value}</strong>
        </span>
      ))}
    </span>
  )
}
