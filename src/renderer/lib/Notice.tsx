import { IconAlertTriangle, IconCircleCheck } from '@tabler/icons-react'
import type { ReactNode } from 'react'

/**
 * A short message in the page (design system: Notice): what happened, then
 * what it means or what to do next.
 */
export function Notice(props: { kind: 'success' | 'warning' | 'error'; title: ReactNode; children?: ReactNode }) {
  const Icon = props.kind === 'success' ? IconCircleCheck : IconAlertTriangle
  return (
    <div className={`notice ${props.kind}`} role={props.kind === 'success' ? 'status' : 'alert'}>
      <Icon aria-hidden="true" size={18} stroke={1.8} />
      <div>
        <div className="notice-title">{props.title}</div>
        {props.children && <div className="notice-text">{props.children}</div>}
      </div>
    </div>
  )
}
