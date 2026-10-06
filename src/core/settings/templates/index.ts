import { loadSettings, type Settings } from '../schema'
import kamiGen5 from './kami-gen5.json'
import omeMultichannel from './ome-multichannel.json'
import oneFilePerChannel from './one-file-per-channel.json'

// Built-in templates ship as plain JSON, exactly like user-saved ones, so no
// protocol ever needs a code path of its own. They are validated on load: a
// broken shipped template should fail loudly, not half-work.
export const BUILT_IN_TEMPLATES: readonly Settings[] = [
  kamiGen5,
  omeMultichannel,
  oneFilePerChannel,
].map((json) => loadSettings(json))
