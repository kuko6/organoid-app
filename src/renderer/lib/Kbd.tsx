import { keyLabel, type KeyBinding } from './commands'

/** A key shown beside the action it runs, labelled from the same binding the keymap uses. */
export function Kbd(props: { binding: KeyBinding }) {
  return <kbd>{keyLabel(props.binding)}</kbd>
}
