import { IconWand } from '@tabler/icons-react'
import type { OutlineAll } from '../annotations/useOutlineAll'
import { outlineAllSummary, outlineAllTitle } from './outlineAllSummary'

/**
 * Outline all images, at the top of the image list it works through: the
 * button (Stop while it runs) and what the run is doing or did. Shown in
 * every project that can outline, so people find it; greyed out, saying why,
 * while every image has outlines or is marked done.
 */
export function OutlineAllControl(props: { outlineAll: OutlineAll }) {
  const { available, remaining, progress, stopping, start, stop } = props.outlineAll
  if (!available) return null
  const running = progress?.running ?? false
  const summary = progress && outlineAllSummary(progress)

  return (
    <div className="rail-outline-all">
      {running ? (
        <button title="Stops after the image being outlined; the outlines made so far stay" disabled={stopping} onClick={stop}>
          {stopping ? 'Stopping…' : 'Stop outlining'}
        </button>
      ) : (
        <button className="with-icon" title={outlineAllTitle(remaining)} disabled={remaining === 0} onClick={start}>
          <IconWand aria-hidden="true" size={14} stroke={1.8} />
          Outline all images
        </button>
      )}
      {summary && (
        <p className="rail-outline-status" role="status" title={summary.details || undefined}>
          <span>{summary.text}</span>
          {summary.warnings.map((warning) => (
            <span key={warning} className="warning">
              {warning}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
