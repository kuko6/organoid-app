import { IconChevronRight } from '@tabler/icons-react'
import type { ReactNode } from 'react'

/** Options most people leave alone, folded under a title and one line saying what is inside. */
export function Fold(props: { title: string; text: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details className="fold" open={props.defaultOpen}>
      <summary>
        <IconChevronRight className="fold-chevron" aria-hidden="true" size={16} stroke={1.8} />
        <span>
          <span className="fold-title">{props.title}</span>
          <span className="fold-text">{props.text}</span>
        </span>
      </summary>
      <div className="fold-body">{props.children}</div>
    </details>
  )
}
