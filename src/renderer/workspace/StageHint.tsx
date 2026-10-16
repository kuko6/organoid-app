import { Kbd } from '../lib/Kbd'
import type { HintPart } from './dockState'

/** One sentence at the top of the image saying what to do next; it never takes the pointer. */
export function StageHint(props: { parts: HintPart[] }) {
  return (
    <p className="stage-hint" role="status">
      {props.parts.map((part, index) =>
        typeof part === 'string' ? (
          part
        ) : 'mouse' in part ? (
          <kbd key={index}>{part.mouse}</kbd>
        ) : (
          <Kbd key={index} binding={part.key} />
        ),
      )}
    </p>
  )
}
