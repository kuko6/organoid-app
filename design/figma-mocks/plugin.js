// Organoid in Figma: ports the Organoid design system (tokens, foundations and
// every component) and draws the app's settled screens with it, from the
// "Organoid" design system and the "Organoid workspace" design canvas.
//
// It writes the design tokens as variables, text and effect styles, then two
// sections on the page that holds node TARGET_NODE_ID (else the current page):
// "Organoid · design system" (foundations and the component library) and
// "Organoid · settled screens" (the screens, made of instances). Running it
// again replaces both sections and updates the variables and styles in place.
//
// The work is split in phases (phaseSystem, phaseScreens) that can also run
// one at a time, each in its own script: later phases find the variables,
// styles and components by name (openExisting).
//
// build.mjs prepends TOKENS (tokens.json), STAGE (stage-outlines.json) and
// SAMPLES (ds-samples.json) and appends stageJpegBase64(); edit this file,
// then run `node build.mjs`.

const TARGET_NODE_ID = '76:2364'
const SECTION_NAME = 'Organoid · settled screens'
const DS_SECTION_NAME = 'Organoid · design system'
const LIBRARY_NAME = 'Organoid components'
const FOUNDATIONS_NAME = 'Organoid foundations'
const SCREEN_W = 1440
const SCREEN_H = 900
const GAP = 80
// The live threshold highlight is the channel colour's complement (TRITC here),
// computed in the app rather than a token.
const HIGHLIGHT = { r: 0, g: 165 / 255, b: 165 / 255 }

// Text styles from tokens.json, plus the few sizes components/bundle.css uses
// that tokens.json leaves out (button labels, hints, rail headings, kbd in the
// dock, object numbers on the stage).
const EXTRA_TYPE = [
  { name: 'body-medium', fontSize: '13px', lineHeight: '18px', fontWeight: 500, family: 'sans', usage: 'Buttons, steps and channel rows.' },
  { name: 'small', fontSize: '12px', lineHeight: '16px', fontWeight: 400, family: 'sans', usage: 'Field hints, choice descriptions, meta and panel text.' },
  { name: 'small-strong', fontSize: '12px', lineHeight: '16px', fontWeight: 600, family: 'sans', usage: 'The dock\'s suggested next step, small primary buttons.' },
  { name: 'caption-medium', fontSize: '11px', lineHeight: '14px', fontWeight: 500, family: 'sans', usage: 'Step numbers.' },
  { name: 'overline', fontSize: '11px', lineHeight: '14px', fontWeight: 600, family: 'sans', letterSpacing: '0.04em', upper: true, usage: 'Rail group headings.' },
  { name: 'tag', fontSize: '10px', lineHeight: '12px', fontWeight: 600, family: 'sans', usage: 'Object numbers on the image.' },
  { name: 'key-small', fontSize: '10px', lineHeight: '14px', fontWeight: 500, family: 'mono', usage: 'Keys inside dock buttons.' },
]

// Tabler icons (outline, 24 px grid) under their Tabler names, the set the app
// ships plus the ones the screens need.
const ICON_PATHS = {
  'pointer-2': ['M14.185 13.14l5.644 -2.202c1.625 -.634 1.538 -2.962 -.13 -3.473l-14.319 -4.382c-1.41 -.431 -2.73 .888 -2.298 2.298l4.382 14.318c.51 1.668 2.84 1.755 3.473 .13l2.202 -5.644a1.84 1.84 0 0 1 1.045 -1.045'],
  click: ['M3 12l3 0', 'M12 3l0 3', 'M7.8 7.8l-2.2 -2.2', 'M16.2 7.8l2.2 -2.2', 'M7.8 16.2l-2.2 2.2', 'M12 12l9 3l-4 2l-2 4l-3 -9'],
  sketching: ['M4 15c2 -4.97 7.356 -11 9 -11c4.25 0 -5.5 11.958 -3 13s5.65 -6.678 7.4 -5.902c1.75 .777 -1.05 7.589 -.3 8.63s3.15 -.897 3.9 -2.728'],
  polygon: ['M10 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M17 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M3 11a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M13 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M6.5 9.5l3.5 -3', 'M14 5.5l3 1.5', 'M18.5 10l-2.5 7', 'M13.5 17.5l-7 -5'],
  wand: ['M6 21l15 -15l-3 -3l-15 15l3 3', 'M15 6l3 3', 'M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2', 'M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2'],
  check: ['M5 12l5 5l10 -10'],
  'chevrons-right': ['M7 7l5 5l-5 5', 'M13 7l5 5l-5 5'],
  'arrow-back-up': ['M9 14l-4 -4l4 -4', 'M5 10h11a4 4 0 1 1 0 8h-1'],
  'arrow-forward-up': ['M15 14l4 -4l-4 -4', 'M19 10h-11a4 4 0 1 0 0 8h1'],
  'chart-histogram': ['M3 3v18h18', 'M20 18v3', 'M16 16v5', 'M12 13v8', 'M8 16v5', 'M3 11c6 0 5 -5 9 -5s3 5 9 5'],
  table: ['M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14z', 'M3 10h18', 'M10 3v18'],
  eye: ['M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0', 'M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6'],
  'eye-off': ['M10.585 10.587a2 2 0 0 0 2.829 2.828', 'M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87', 'M3 3l18 18'],
  'chevron-left': ['M15 6l-6 6l6 6'],
  'chevron-right': ['M9 6l6 6l-6 6'],
  'chevron-up': ['M6 15l6 -6l6 6'],
  'chevron-down': ['M6 9l6 6l6 -6'],
  'arrow-up': ['M12 5l0 14', 'M18 11l-6 -6', 'M6 11l6 -6'],
  'arrow-down': ['M12 5l0 14', 'M18 13l-6 6', 'M6 13l6 6'],
  'circle-check': ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M9 12l2 2l4 -4'],
  'alert-triangle': ['M12 9v4', 'M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0', 'M12 16h.01'],
  x: ['M18 6l-12 12', 'M6 6l12 12'],
  plus: ['M12 5l0 14', 'M5 12l14 0'],
  search: ['M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0', 'M21 21l-6 -6'],
  settings: [
    'M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065',
    'M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
  ],
  'folder-plus': ['M12 19h-7a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v3.5', 'M16 19h6', 'M19 16v6'],
  'folder-open': ['M5 19l2.757 -7.351a1 1 0 0 1 .936 -.649h12.307a1 1 0 0 1 .986 1.164l-.996 5.211a2 2 0 0 1 -1.964 1.625h-14.026a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2'],
  copy: [
    'M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z',
    'M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1',
  ],
}

// The design system's six principles, from its README.
const PRINCIPLES = [
  ['Image first.', 'The stage is black in every theme and fills everything the chrome does not need. Chrome is neutral grey; the only saturated colours on screen belong to the image: channels and outlines.'],
  ['One accent means "here".', '`accent` marks the current tool, step, tab, selected chip and the focus ring, and fills the one primary button per screen. Never use it for decoration.'],
  ['Words, not just icons.', 'Every dock button and every action carries a label. Icon-only buttons are allowed only for previous/next, close, show/hide and undo/redo, and each has a tooltip.'],
  ['Show the shortcut where the action is.', 'This is repetitive work; shortcuts are how people get fast. Put a Kbd beside each dock and channel label, and end every tooltip with the key in parentheses: "Next image (])".'],
  ['Say the next step.', 'One dock button at a time may be the suggested next step, and a stage hint says in a sentence what to do. A first-time user should be able to finish an image by reading the screen.'],
  ['Familiar layout.', 'Image list on the left like Finder\'s sidebar, tools in a dock along the bottom of the image like Preview\'s markup bar, channels on the right like napari\'s layer list and ZEN\'s channel panel, settings in a dialog with steps.'],
]

// Variable groups in Figma; the CSS name stays the code syntax.
function colorGroup(name) {
  if (name.startsWith('channel-')) return 'channel'
  if (/^(stage|float-|outline|draft|handle|prompt-)/.test(name)) return 'stage'
  return 'chrome'
}

// Component key -> its name in Figma, which is how later phases find it.
const COMPONENTS = {
  Kbd: 'Kbd',
  Button: 'Button',
  IconButton: 'Icon button',
  TextButton: 'Text button',
  Chip: 'Chip',
  Input: 'Input',
  Field: 'Field',
  Checkbox: 'Checkbox',
  Radio: 'Radio',
  Choice: 'Choice',
  Segment: 'Segment',
  Switch: 'Switch',
  Step: 'Step',
  Notice: 'Notice',
  Progress: 'Progress',
  TableCell: 'Table cell',
  RailItem: 'Rail item',
  RailGroup: 'Rail group',
  ProjectRow: 'Project row',
  ChannelRow: 'Channel row',
  DockButton: 'Dock button',
  MenuItem: 'Menu item',
  ColourButton: 'Colour button',
  ObjectLabel: 'Object label',
  Click: 'Click',
  VertexHandle: 'Vertex handle',
  StageHint: 'Stage hint',
  TopBar: 'Top bar',
  ImageRail: 'Image rail',
  Dock: 'Dock',
  ChannelList: 'Channel list',
  ChannelEditor: 'Channel editor',
  ColourMenu: 'Colour menu',
  DrawMenu: 'Draw menu',
  ChannelMenu: 'Channel menu',
  MeasurementsPanel: 'Measurements panel',
  ThresholdPanel: 'Threshold panel',
  SegmentedControl: 'Segmented control',
  Dialog: 'Dialog',
  AppSettings: 'App settings',
}

// The library's columns, following the design system's groups.
const GROUPS = ['Actions', 'Forms', 'Navigation', 'Data and feedback', 'Image stage', 'Panels', 'Annotations', 'Overlays']

// ---------------------------------------------------------------------------
// State shared by the builders
// ---------------------------------------------------------------------------

const V = {} // colour token -> Variable
const NUM = { space: new Map(), radius: new Map() } // px value -> Variable
const RGB = {} // colour token -> dark value, the paint's fallback colour
const TS = {} // text style name -> TextStyle
const FX = {} // effect style name -> EffectStyle
const ICONS = {} // icon name -> ComponentNode
const C = {} // component key -> ComponentNode | ComponentSetNode
const FONTS = {} // 'sans' | 'mono' -> { 400, 500, 600 } FontName
const MODES = {} // 'dark' | 'light' | 'safe' -> mode id of the colour collection, when it exists
let colourCollection = null
const notes = []
let pending = [] // style assignments (async under dynamic-page)
let stageImage = null // image hash of the stage picture, when there is one

const px = (v) => parseFloat(v)

function hexToRgba(hex) {
  const h = hex.replace('#', '')
  const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 }
}

function themed(value) {
  if (typeof value === 'string') return { dark: value, light: value, safe: value }
  const dark = value.dark
  return { dark, light: value.light || dark, safe: value.safe || dark }
}

async function settle() {
  while (pending.length) {
    const batch = pending
    pending = []
    await Promise.all(batch)
  }
}

// ---------------------------------------------------------------------------
// Tokens: variables, text styles, effect styles
// ---------------------------------------------------------------------------

async function ensureCollection(name) {
  const all = await figma.variables.getLocalVariableCollectionsAsync()
  return all.find((c) => c.name === name) || figma.variables.createVariableCollection(name)
}

async function localVariables(collection) {
  const vars = await Promise.all(collection.variableIds.map((id) => figma.variables.getVariableByIdAsync(id)))
  return new Map(vars.filter(Boolean).map((v) => [v.name, v]))
}

function ensureMode(collection, name, index) {
  const found = collection.modes.find((m) => m.name === name)
  if (found) return found.modeId
  if (index === 0) {
    collection.renameMode(collection.modes[0].modeId, name)
    return collection.modes[0].modeId
  }
  try {
    return collection.addMode(name)
  } catch (e) {
    // Starter files allow one mode per collection: keep Dark only.
    notes.push(`no ${name} mode (${e.message})`)
    return null
  }
}

async function buildVariables() {
  const colours = await ensureCollection('Organoid colour')
  colourCollection = colours
  MODES.dark = ensureMode(colours, 'Dark', 0)
  MODES.light = ensureMode(colours, 'Light', 1)
  MODES.safe = ensureMode(colours, 'Colour-blind safe', 2)
  const existing = await localVariables(colours)
  for (const token of TOKENS.color.tokens) {
    const name = `${colorGroup(token.name)}/${token.name}`
    const v = existing.get(name) || figma.variables.createVariable(name, colours, 'COLOR')
    const values = themed(token.value)
    for (const mode of ['dark', 'light', 'safe']) {
      if (MODES[mode]) v.setValueForMode(MODES[mode], hexToRgba(values[mode]))
    }
    v.scopes = ['ALL_FILLS', 'STROKE_COLOR', 'EFFECT_COLOR']
    v.description = token.usage || ''
    v.setVariableCodeSyntax('WEB', `var(--${token.name})`)
    V[token.name] = v
    const { r, g, b } = hexToRgba(values.dark)
    RGB[token.name] = { r, g, b }
  }

  const sizes = await ensureCollection('Organoid size')
  ensureMode(sizes, 'Value', 0)
  const sizeModeId = sizes.modes[0].modeId
  const existingSizes = await localVariables(sizes)
  const groups = [
    ['space', TOKENS.spacing.tokens, ['GAP']],
    ['radius', TOKENS.radius.tokens, ['CORNER_RADIUS']],
    ['size', TOKENS.size.tokens, ['WIDTH_HEIGHT']],
  ]
  for (const [group, tokens, scopes] of groups) {
    for (const token of tokens) {
      const name = `${group}/${token.name}`
      const v = existingSizes.get(name) || figma.variables.createVariable(name, sizes, 'FLOAT')
      v.setValueForMode(sizeModeId, px(token.value))
      v.scopes = scopes
      v.description = token.usage || ''
      v.setVariableCodeSyntax('WEB', `var(--${token.name})`)
      if (NUM[group]) NUM[group].set(px(token.value), v)
    }
  }
}

async function resolveFonts() {
  const available = await figma.listAvailableFontsAsync()
  const styles = new Map()
  for (const { fontName } of available) {
    if (!styles.has(fontName.family)) styles.set(fontName.family, new Set())
    styles.get(fontName.family).add(fontName.style)
  }
  const pick = (families, weights) => {
    for (const family of families) {
      const have = styles.get(family)
      if (!have) continue
      const out = {}
      for (const [weight, names] of Object.entries(weights)) {
        const style = names.find((n) => have.has(n))
        if (!style) break
        out[weight] = { family, style }
      }
      if (Object.keys(out).length === Object.keys(weights).length) return out
    }
    return null
  }
  const semibold = ['Semibold', 'Semi Bold', 'SemiBold', 'Bold']
  // The app uses the system font (-apple-system, SF Pro on a Mac); Inter
  // stands in where SF Pro isn't installed.
  FONTS.sans = pick(['SF Pro Text', 'SF Pro', 'Inter'], { 400: ['Regular'], 500: ['Medium'], 600: semibold })
  FONTS.mono = pick(['SF Mono', 'Menlo', 'Roboto Mono'], { 400: ['Regular'], 500: ['Medium', 'Regular'], 600: ['Semibold', 'Bold', 'Medium'] })
  if (!FONTS.sans || !FONTS.mono) throw new Error('No usable font: install SF Pro or enable Inter and Roboto Mono')
  const all = [...Object.values(FONTS.sans), ...Object.values(FONTS.mono), { family: 'Inter', style: 'Regular' }]
  await Promise.all(all.map((f) => figma.loadFontAsync(f)))
  if (FONTS.sans[400].family === 'Inter') notes.push('SF Pro not installed, used Inter')
}

function typeSpecs() {
  const specs = []
  for (const group of TOKENS.type.groups) {
    for (const s of group.styles) specs.push(Object.assign({}, s, { family: group.family }))
  }
  return specs.concat(EXTRA_TYPE)
}

async function buildTextStyles() {
  const existing = new Map((await figma.getLocalTextStylesAsync()).map((s) => [s.name, s]))
  for (const spec of typeSpecs()) {
    const name = `Organoid/${spec.name}`
    const style = existing.get(name) || figma.createTextStyle()
    style.name = name
    style.fontName = FONTS[spec.family][spec.fontWeight]
    style.fontSize = px(spec.fontSize)
    style.lineHeight = { value: px(spec.lineHeight), unit: 'PIXELS' }
    style.letterSpacing = { value: spec.letterSpacing ? px(spec.letterSpacing) * 100 : 0, unit: 'PERCENT' }
    style.textCase = spec.upper ? 'UPPER' : 'ORIGINAL'
    style.description = spec.usage || ''
    TS[spec.name] = style
  }
}

function parseShadow(css) {
  const m = css.match(/(-?\d+)(?:px)?\s+(-?\d+)px\s+(\d+)px\s+rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/)
  if (!m) throw new Error(`Unreadable shadow ${css}`)
  return {
    type: 'DROP_SHADOW',
    color: { r: +m[4] / 255, g: +m[5] / 255, b: +m[6] / 255, a: +m[7] },
    offset: { x: +m[1], y: +m[2] },
    radius: +m[3],
    spread: 0,
    visible: true,
    blendMode: 'NORMAL',
  }
}

async function buildEffectStyles() {
  const existing = new Map((await figma.getLocalEffectStylesAsync()).map((s) => [s.name, s]))
  const shadows = {}
  for (const token of TOKENS.shadow.tokens) {
    const name = `Organoid/${token.name}`
    const style = existing.get(name) || figma.createEffectStyle()
    style.name = name
    const effects = [parseShadow(themed(token.value).dark)]
    // Floating panels also blur what is behind them (backdrop-filter in the app).
    if (token.name === 'shadow-float') effects.push({ type: 'BACKGROUND_BLUR', blurType: 'NORMAL', radius: 16, visible: true })
    style.effects = effects
    style.description = token.usage || ''
    FX[token.name.replace('shadow-', '')] = style
    shadows[token.name] = effects
  }
  // Menus over the stage cast both shadows and blur like the panels.
  const name = 'Organoid/shadow-menu-float'
  const style = existing.get(name) || figma.createEffectStyle()
  style.name = name
  style.effects = [shadows['shadow-menu'][0], shadows['shadow-float'][0], shadows['shadow-float'][1]]
  style.description = 'Menus that open from floating panels and the dock: shadow-menu and shadow-float together.'
  FX['menu-float'] = style
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function paint(token, opacity) {
  if (!V[token]) throw new Error(`Unknown colour token ${token}`)
  const p = figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: RGB[token] }, 'color', V[token])
  return opacity == null ? p : Object.assign({}, p, { opacity })
}

function bindNumber(node, field, value, group) {
  const v = NUM[group].get(value)
  if (!v) return
  try {
    node.setBoundVariable(field, v)
  } catch (e) {
    // A binding is a nicety; the raw value is already set.
  }
}

function setStroke(node, token, weight = 1, sides) {
  node.strokes = [paint(token)]
  node.strokeAlign = 'INSIDE'
  if (!sides) {
    node.strokeWeight = weight
    return
  }
  node.strokeTopWeight = sides.top || 0
  node.strokeRightWeight = sides.right || 0
  node.strokeBottomWeight = sides.bottom || 0
  node.strokeLeftWeight = sides.left || 0
}

function setRadius(node, r) {
  node.cornerRadius = r
  bindNumber(node, 'cornerRadius', r, 'radius')
}

function setPadding(node, pad) {
  const [t, r, b, l] = Array.isArray(pad) ? (pad.length === 2 ? [pad[0], pad[1], pad[0], pad[1]] : pad) : [pad, pad, pad, pad]
  node.paddingTop = t
  node.paddingRight = r
  node.paddingBottom = b
  node.paddingLeft = l
  for (const [field, value] of [['paddingTop', t], ['paddingRight', r], ['paddingBottom', b], ['paddingLeft', l]]) {
    bindNumber(node, field, value, 'space')
  }
}

// Styles any frame-like node (frame, component) from an options object:
// dir 'H' | 'V' | 'NONE', gap, pad, align (counter axis), justify (primary
// axis), fill (token or paints), stroke, strokeWeight, sides, radius,
// opacity, effect ('float' | 'menu' | 'dialog' | 'menu-float'), clip, w, h
// (fixed sizes), wrap (row gap when the row wraps).
function style(node, o = {}) {
  node.fills = o.fill == null ? [] : Array.isArray(o.fill) ? o.fill : [paint(o.fill)]
  node.clipsContent = !!o.clip
  const dir = o.dir || 'H'
  if (dir !== 'NONE') {
    node.layoutMode = dir === 'V' ? 'VERTICAL' : 'HORIZONTAL'
    node.itemSpacing = o.gap || 0
    if (o.gap) bindNumber(node, 'itemSpacing', o.gap, 'space')
    setPadding(node, o.pad || 0)
    node.primaryAxisAlignItems = o.justify || 'MIN'
    node.counterAxisAlignItems = o.align || (dir === 'H' ? 'CENTER' : 'MIN')
  }
  node.resize(o.w || 100, o.h || 100)
  if (dir !== 'NONE') {
    node.layoutSizingHorizontal = o.w ? 'FIXED' : 'HUG'
    node.layoutSizingVertical = o.h ? 'FIXED' : 'HUG'
    if (o.wrap != null) {
      node.layoutWrap = 'WRAP'
      node.counterAxisSpacing = o.wrap
    }
  }
  if (o.stroke) setStroke(node, o.stroke, o.strokeWeight || 1, o.sides)
  if (o.radius != null) setRadius(node, o.radius)
  if (o.opacity != null) node.opacity = o.opacity
  if (o.effect) pending.push(node.setEffectStyleIdAsync(FX[o.effect].id))
  return node
}

function frame(name, o = {}, children = []) {
  const f = figma.createFrame()
  f.name = name
  style(f, o)
  for (const c of children) add(f, c)
  return f
}

// Appends child (or [child, opts]) to an auto-layout parent. opts: fillW,
// fillH, abs ({ x, y } inside the parent, out of the flow).
function add(parent, entry, opts) {
  if (!entry) return null
  const [child, o] = Array.isArray(entry) ? entry : [entry, opts || {}]
  parent.appendChild(child)
  if (o.abs) {
    child.layoutPositioning = 'ABSOLUTE'
    child.x = o.abs.x
    child.y = o.abs.y
  }
  if (o.fillW) {
    if (child.type === 'TEXT') child.textAutoResize = 'HEIGHT'
    child.layoutSizingHorizontal = 'FILL'
  }
  if (o.fillH) child.layoutSizingVertical = 'FILL'
  return child
}

const fillW = (node) => [node, { fillW: true }]

// Places a node at x, y inside a frame without auto layout.
function place(parent, node, x, y) {
  parent.appendChild(node)
  node.x = x
  node.y = y
  return node
}

function spacer(name = 'Spacer', h = 1, w = 1) {
  const f = figma.createFrame()
  f.name = name
  f.fills = []
  f.resize(w, h)
  return f
}

const grow = () => fillW(spacer('Spacer'))

function applyTextStyle(t, st) {
  t.fontName = st.fontName
  t.fontSize = st.fontSize
  t.lineHeight = st.lineHeight
  t.letterSpacing = st.letterSpacing
  t.textCase = st.textCase
}

function text(str, styleName, colour, o = {}) {
  const st = TS[styleName]
  if (!st) throw new Error(`Unknown text style ${styleName}`)
  const t = figma.createText()
  t.name = o.name || str.slice(0, 48)
  // Set from the style too, so sizes are right before the async style lands.
  applyTextStyle(t, st)
  t.characters = str
  t.fills = [paint(colour)]
  if (o.align) t.textAlignHorizontal = o.align
  if (o.width) {
    t.textAutoResize = 'HEIGHT'
    t.resize(o.width, t.height)
  }
  if (o.truncate) {
    t.textTruncation = 'ENDING'
    t.maxLines = 1
  }
  if (o.style !== false) pending.push(t.setTextStyleIdAsync(st.id))
  return t
}

// Text with emphasised runs: parts are strings or { strong: string }. The
// style lands first, then the runs (a style resets per-character fonts).
function richText(parts, styleName, colour, strongStyle, strongColour, o = {}) {
  const runs = []
  let str = ''
  for (const p of parts) {
    const s = typeof p === 'string' ? p : p.strong
    if (typeof p !== 'string') runs.push([str.length, str.length + s.length])
    str += s
  }
  const t = text(str, styleName, colour, Object.assign({}, o, { style: false }))
  const strong = TS[strongStyle]
  const emphasise = () => {
    for (const [a, b] of runs) {
      t.setRangeFontName(a, b, strong.fontName)
      t.setRangeFills(a, b, [paint(strongColour)])
    }
  }
  pending.push(t.setTextStyleIdAsync(TS[styleName].id).then(emphasise))
  return t
}

// Restyles a text node, an instance's text layer included (an override).
function restyle(t, styleName) {
  applyTextStyle(t, TS[styleName])
  pending.push(t.setTextStyleIdAsync(TS[styleName].id))
}

function rect(name, w, h, fillToken, o = {}) {
  const r = figma.createRectangle()
  r.name = name
  r.resize(w, h)
  r.fills = fillToken ? [paint(fillToken, o.opacity)] : []
  if (o.radius != null) setRadius(r, o.radius)
  return r
}

// A channel colour: the 14 px rounded square (list, table) or the 10 px dot.
function swatch(token, kind = 'square') {
  return kind === 'dot' ? rect('Swatch', 10, 10, token, { radius: 999 }) : rect('Swatch', 14, 14, token, { radius: 4 })
}

function tint(node, token) {
  for (const v of node.findAll((n) => n.type === 'VECTOR')) v.strokes = [paint(token)]
}

function icon(name, size, colour) {
  if (!ICONS[name]) throw new Error(`Unknown icon ${name}`)
  const i = ICONS[name].createInstance()
  i.name = name
  if (size !== 18) i.resize(size, size)
  tint(i, colour)
  return i
}

const pointsPath = (pts, close) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ') + (close ? ' Z' : '')
const rectPath = (x, y, w, h) => `M${x} ${y} H${x + w} V${y + h} H${x} Z`

// One SVG path as its own vector, w x h over a viewBox of the same size.
// look: fill / stroke (token or { raw: rgb }), fillOpacity, weight, dash,
// opacity, align.
function shape(name, w, h, d, look) {
  const svg = figma.createNodeFromSvg(`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="${d}" stroke="#000000" stroke-width="1"/></svg>`)
  svg.name = name
  svg.fills = []
  svg.clipsContent = false
  const asPaint = (c, op) => (typeof c === 'string' ? paint(c, op) : Object.assign({ type: 'SOLID', color: c.raw }, op == null ? {} : { opacity: op }))
  for (const v of svg.findAll((n) => n.type === 'VECTOR')) {
    v.name = name
    v.fills = look.fill ? [asPaint(look.fill, look.fillOpacity)] : []
    v.strokes = look.stroke ? [asPaint(look.stroke)] : []
    v.strokeWeight = look.weight || 1
    v.strokeAlign = 'CENTER'
    v.strokeJoin = 'ROUND'
    if (look.dash) v.dashPattern = look.dash
    if (look.opacity != null) v.opacity = look.opacity
  }
  return svg
}

function parseVariant(name) {
  const out = {}
  for (const part of name.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim())
    out[k] = v
  }
  return out
}

function variantOf(set, want) {
  const found = set.children.find((c) => {
    const p = parseVariant(c.name)
    return Object.entries(want).every(([k, v]) => p[k] === v)
  })
  if (!found) throw new Error(`${set.name} has no variant ${JSON.stringify(want)}`)
  return found
}

// Sets component properties by their display names (TEXT, BOOLEAN and
// INSTANCE_SWAP keys carry a #id suffix).
function setProps(instance, props) {
  const defs = instance.componentProperties
  const out = {}
  for (const [name, value] of Object.entries(props)) {
    const key = Object.keys(defs).find((k) => k === name || k.split('#')[0] === name)
    if (!key) throw new Error(`${instance.name} has no property ${name}`)
    out[key] = value
  }
  if (Object.keys(out).length) instance.setProperties(out)
  return instance
}

function use(componentName, variant = {}, props = {}) {
  const c = C[componentName]
  if (!c) throw new Error(`Unknown component ${componentName}`)
  const main = c.type === 'COMPONENT_SET' ? variantOf(c, variant) : c
  const i = main.createInstance()
  i.name = componentName
  return setProps(i, props)
}

function nested(instance, name) {
  const found = instance.findOne((n) => n.type === 'INSTANCE' && n.name === name)
  if (!found) throw new Error(`${instance.name} has no nested ${name}`)
  return found
}

// ---------------------------------------------------------------------------
// Library layout and component plumbing
// ---------------------------------------------------------------------------

function component(name, o, children = []) {
  const c = figma.createComponent()
  c.name = name
  style(c, o)
  for (const child of children) add(c, child)
  return c
}

function textProp(comp, label, node) {
  const key = comp.addComponentProperty(label, 'TEXT', node.characters)
  node.componentPropertyReferences = Object.assign({}, node.componentPropertyReferences, { characters: key })
}

function boolProp(comp, label, node, value) {
  const key = comp.addComponentProperty(label, 'BOOLEAN', value)
  node.visible = value // the layer starts as the default says
  node.componentPropertyReferences = Object.assign({}, node.componentPropertyReferences, { visible: key })
}

function swapProp(comp, label, instance, componentId) {
  const key = comp.addComponentProperty(label, 'INSTANCE_SWAP', componentId)
  instance.componentPropertyReferences = Object.assign({}, instance.componentPropertyReferences, { mainComponent: key })
}

let library // the frame that holds the component sets
const columns = {} // group -> column frame

function buildLibraryFrame(parent) {
  library = frame(LIBRARY_NAME, { dir: 'V', gap: 48, pad: 64, fill: 'window', radius: 10 })
  add(parent, library)
  const head = add(library, frame('Header', { dir: 'V', gap: 4 }))
  add(head, text('Components', 'display', 'text'))
  add(head, text('Every Organoid component, with its variants and properties. The screens are made of these instances.', 'body', 'text-muted'))
  const row = add(library, frame('Groups', { dir: 'H', gap: 96, align: 'MIN' }))
  for (const g of GROUPS) {
    const col = add(row, frame(g, { dir: 'V', gap: 40 }))
    add(col, text(g, 'title', 'text', { name: 'Group' }))
    columns[g] = col
  }
}

function shelf(group, title, nodes, description, o = {}) {
  const s = frame(title, { dir: 'V', gap: 12 })
  add(s, text(title, 'heading', 'text'))
  if (description) add(s, text(description, 'small', 'text-muted', { name: 'Description', width: o.noteWidth || 420 }))
  const row = add(s, frame('Items', o.wrapWidth ? { dir: 'H', gap: 16, w: o.wrapWidth, wrap: 16, align: 'MIN' } : { dir: 'H', gap: 24, align: 'MIN' }))
  if (o.wrapWidth) row.layoutSizingVertical = 'HUG'
  for (const n of nodes) add(row, n)
  add(columns[group], s)
  for (const n of nodes) if (description && (n.type === 'COMPONENT' || n.type === 'COMPONENT_SET')) n.description = description
  return s
}

function combine(key, variants, group, description) {
  const set = figma.combineAsVariants(variants, figma.currentPage)
  set.name = COMPONENTS[key]
  try {
    set.layoutMode = 'VERTICAL'
    set.itemSpacing = 12
    setPadding(set, 16)
    set.primaryAxisSizingMode = 'AUTO'
    set.counterAxisSizingMode = 'AUTO'
  } catch (e) {
    // Without auto layout on the set, stack the variants by hand.
    let y = 16
    let w = 0
    for (const v of set.children) {
      v.x = 16
      v.y = y
      y += v.height + 12
      w = Math.max(w, v.width)
    }
    set.resizeWithoutConstraints(w + 32, y + 4)
  }
  set.fills = []
  set.strokes = [{ type: 'SOLID', color: { r: 0.592, g: 0.278, b: 1 } }]
  set.dashPattern = [10, 5]
  set.cornerRadius = 5
  shelf(group, set.name, [set], description)
  C[key] = set
  return set
}

function single(key, comp, group, description) {
  comp.name = COMPONENTS[key]
  shelf(group, comp.name, [comp], description)
  C[key] = comp
  return comp
}

// A finished frame becomes a component (a composite of other instances).
// Figma replaces the frame and its layers with new nodes, so styles still
// pending on the old ones must land first, and old references go stale.
async function composite(key, built, group, description) {
  await settle()
  const comp = figma.createComponentFromNode(built)
  comp.name = COMPONENTS[key]
  shelf(group, comp.name, [comp], description)
  C[key] = comp
  return comp
}

// ---------------------------------------------------------------------------
// Primitive components
// ---------------------------------------------------------------------------

function buildIcons() {
  const nodes = []
  for (const [name, paths] of Object.entries(ICON_PATHS)) {
    const body = paths
      .map((d) => `<path d="${d}" stroke="#F2F2F4" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join('')
    const svg = figma.createNodeFromSvg(`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${body}</svg>`)
    const comp = figma.createComponentFromNode(svg)
    comp.name = `icon/${name}`
    comp.fills = []
    comp.clipsContent = false
    for (const v of comp.findAll((n) => n.type === 'VECTOR')) {
      v.strokes = [paint('text')]
      v.strokeWeight = 1.2 // 1.6 on the 24 px grid, drawn at 18 px
      v.constraints = { horizontal: 'SCALE', vertical: 'SCALE' }
    }
    ICONS[name] = comp
    nodes.push(comp)
  }
  shelf('Actions', 'Icons', nodes, 'Tabler icons, outline, 1.6 stroke on their 24 px grid: 18 px in the dock, 14 px inline. Tint the vector strokes; never a second icon set.', { wrapWidth: 420 })
}

function buildKbd() {
  const variants = []
  const looks = {
    Chrome: ['border-control', 'text-muted'],
    Float: ['float-control', 'float-muted'],
    Accent: ['float-on-accent', 'float-on-accent'],
  }
  for (const [context, [edge, ink]] of Object.entries(looks)) {
    for (const size of ['Default', 'Dock']) {
      const h = size === 'Dock' ? 16 : 18
      const c = component(`Context=${context}, Size=${size}`, { dir: 'H', pad: [0, 4], justify: 'CENTER', h, stroke: edge, radius: 4 })
      c.minWidth = h
      const t = add(c, text('S', size === 'Dock' ? 'key-small' : 'key', ink, { name: 'Key' }))
      textProp(c, 'Key', t)
      variants.push(c)
    }
  }
  combine('Kbd', variants, 'Actions', 'A keyboard key beside the action it triggers; one per key, so ⌘E is two. Chrome on window surfaces, Float on the stage, Accent on the accent fill of the dock\'s next step.')
}

function buildButtons() {
  const variants = []
  const looks = {
    Default: { fill: 'surface', stroke: 'border-control', ink: 'text' },
    Primary: { fill: 'accent', ink: 'on-accent', strong: true },
    Quiet: { ink: 'text-muted' },
    Pressed: { fill: 'surface-raised', stroke: 'border-control', ink: 'text' },
    Disabled: { fill: 'surface', stroke: 'border-control', ink: 'text-disabled' },
  }
  const sizes = { Medium: [30, 12, 7], Large: [36, 16, 7], Small: [24, 8, 5] }
  for (const [look, l] of Object.entries(looks)) {
    for (const [size, [h, padX, r]] of Object.entries(sizes)) {
      const c = component(`Variant=${look}, Size=${size}`, { dir: 'H', gap: 6, pad: [0, padX], justify: 'CENTER', h, fill: l.fill, stroke: l.stroke, radius: r })
      const ic = add(c, icon('plus', 14, l.ink))
      ic.name = 'Icon'
      const labelStyle = size === 'Small' ? (l.strong ? 'small-strong' : 'label') : l.strong ? 'body-strong' : 'body-medium'
      const t = add(c, text('Button', labelStyle, l.ink, { name: 'Label' }))
      textProp(c, 'Label', t)
      boolProp(c, 'Show icon', ic, false)
      swapProp(c, 'Icon', ic, ICONS.plus.id)
      variants.push(c)
    }
  }
  combine('Button', variants, 'Actions', 'Runs an action. One Primary per screen or dialog; Quiet for Cancel and inside dense panels; Large only for the start screen; Pressed is a top-bar panel toggle that is open (raised, never accent). Disabled keeps its label and explains why in the tooltip.')

  const iconVariants = []
  for (const [look, l] of Object.entries({ Quiet: { ink: 'text-muted' }, Default: { fill: 'surface', stroke: 'border-control', ink: 'text' } })) {
    for (const [size, [box, glyph, r]] of Object.entries({ Medium: [30, 18, 7], Small: [24, 14, 5] })) {
      const c = component(`Variant=${look}, Size=${size}`, { dir: 'H', justify: 'CENTER', w: box, h: box, fill: l.fill, stroke: l.stroke, radius: r })
      const ic = add(c, icon('x', glyph, l.ink))
      ic.name = 'Icon'
      swapProp(c, 'Icon', ic, ICONS.x.id)
      iconVariants.push(c)
    }
  }
  combine('IconButton', iconVariants, 'Actions', 'Icon only, for previous/next, close, show/hide and undo/redo. Always with a tooltip that ends with the key.')

  const textVariants = []
  for (const [look, ink] of Object.entries({ Default: 'float-muted', Accent: 'float-accent' })) {
    const c = component(`Variant=${look}`, { dir: 'H', pad: [0, 6], h: 24, radius: 5 })
    const t = add(c, text(look === 'Accent' ? 'Auto' : 'Reset', 'label', ink, { name: 'Label' }))
    textProp(c, 'Label', t)
    textVariants.push(c)
  }
  combine('TextButton', textVariants, 'Actions', 'A word as a button inside floating panels: Copy, Auto, Reset, Set threshold…. Accent for the suggested one.')
}

function buildChip() {
  const looks = {
    'Chrome/Default': { edge: 'border-control', ink: 'text', value: 'text-muted' },
    'Chrome/Selected': { edge: 'accent', fill: 'selected', ink: 'accent-text', value: 'accent-text' },
    'Float/Default': { edge: 'float-control', ink: 'float-text', value: 'float-muted' },
    'Float/Selected': { edge: 'float-accent', fill: 'float-accent-soft', ink: 'float-accent', value: 'float-accent' },
  }
  const variants = []
  for (const [k, l] of Object.entries(looks)) {
    const [context, state] = k.split('/')
    const c = component(`Context=${context}, State=${state}`, { dir: 'H', gap: 6, pad: [0, 10], h: 24, stroke: l.edge, fill: l.fill, radius: 999 })
    const ic = add(c, icon('eye', 14, l.ink))
    ic.name = 'Icon'
    const sw = add(c, swatch('channel-green', 'dot'))
    const label = add(c, text(state === 'Selected' ? 'GFP' : 'TRITC', 'label', l.ink, { name: 'Label' }))
    const value = add(c, text('75', 'label', l.value, { name: 'Value' }))
    textProp(c, 'Label', label)
    textProp(c, 'Value', value)
    boolProp(c, 'Show label', label, true)
    boolProp(c, 'Show value', value, false)
    boolProp(c, 'Show swatch', sw, false)
    boolProp(c, 'Show icon', ic, false)
    swapProp(c, 'Icon', ic, ICONS.eye.id)
    variants.push(c)
  }
  combine('Chip', variants, 'Actions', 'Picks one or several options from a short set: channels, automatic threshold methods, scopes. A channel chip always shows its swatch; Float inside panels on the stage. Override the swatch fill per channel.')
}

function buildInput() {
  const kinds = [
    ['Text', 'Default', 'Default', 'Chrome', 30, 'body', 'Kami organoids'],
    ['Text', 'Compact', 'Default', 'Chrome', 26, 'body', 'DAPI'],
    ['Mono', 'Default', 'Default', 'Chrome', 30, 'numeric', '{sample}{roi}'],
    ['Mono', 'Compact', 'Default', 'Chrome', 26, 'numeric', 'dapi'],
    ['Select', 'Default', 'Default', 'Chrome', 30, 'body', 'File name'],
    ['Search', 'Default', 'Default', 'Chrome', 30, 'body', 'Filter images'],
    ['Text', 'Default', 'Invalid', 'Chrome', 30, 'body', '1.5 px'],
    ['Mono', 'Default', 'Invalid', 'Chrome', 30, 'numeric', '(?<patient>P\\d+)_(?<roi'],
    ['Text', 'Default', 'Default', 'Float', 30, 'body', '180'],
    ['Text', 'Compact', 'Default', 'Float', 26, 'small', '37'],
  ]
  const variants = []
  for (const [kind, size, state, context, h, typeName, sample] of kinds) {
    const float = context === 'Float'
    const c = component(`Kind=${kind}, Size=${size}, State=${state}, Context=${context}`, {
      dir: 'H',
      gap: 6,
      pad: [0, 8],
      w: float ? 100 : 240,
      h,
      fill: float ? 'stage' : 'surface-sunken',
      stroke: state === 'Invalid' ? 'danger' : float ? 'float-control' : 'border-control',
      radius: 5,
    })
    if (kind === 'Search') add(c, icon('search', 14, 'text-muted'))
    const ink = kind === 'Search' ? 'text-muted' : float ? 'float-text' : 'text'
    const t = add(c, text(sample, typeName, ink, { name: 'Value', truncate: true }), { fillW: true })
    textProp(c, 'Value', t)
    if (kind === 'Select') add(c, icon('chevron-down', 14, 'text-muted'))
    variants.push(c)
  }
  combine('Input', variants, 'Forms', 'Text field, select and search. Mono for patterns and paths, Invalid on error (with an error line below), Float inside panels on the stage. Fill the width of its column.')

  const fields = []
  for (const state of ['Default', 'Error']) {
    const error = state === 'Error'
    const c = component(`State=${state}`, { dir: 'V', gap: 4, w: 298 })
    const label = add(c, text(error ? 'File name pattern' : 'Smoothing', 'label', 'text', { name: 'Label' }), { fillW: true })
    const inp = add(c, use('Input', { Kind: error ? 'Mono' : 'Text', Size: 'Default', State: error ? 'Invalid' : 'Default', Context: 'Chrome' }, { Value: error ? '(?<patient>P\\d+)_(?<roi' : '1.5' }), { fillW: true })
    inp.name = 'Input'
    inp.isExposedInstance = true
    const msg = add(c, text(error ? 'The pattern is not finished: a bracket is still open.' : 'In pixels. 0 keeps the outline exactly on the mask.', 'small', error ? 'danger' : 'text-muted', { name: 'Message' }), { fillW: true })
    textProp(c, 'Label', label)
    textProp(c, 'Message', msg)
    boolProp(c, 'Show message', msg, true)
    fields.push(c)
  }
  combine('Field', fields, 'Forms', 'A labelled input with a hint (what it does to the result) or an error (what is wrong and how to fix it). Units go in the hint, never only in the placeholder.')
}

function checkMark(size, token, weight) {
  const svg = figma.createNodeFromSvg(
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 12l5 5l10 -10" stroke="#04131A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  )
  svg.name = 'Check'
  svg.fills = []
  for (const v of svg.findAll((n) => n.type === 'VECTOR')) {
    v.strokes = [paint(token)]
    v.strokeWeight = weight
  }
  return svg
}

async function buildToggles() {
  const variants = []
  const looks = {
    Chrome: { size: 14, r: 3, edge: 'border-control', ground: 'surface-sunken', on: 'accent', ink: 'on-accent', w: 1 },
    Float: { size: 16, r: 4, edge: 'float-control', ground: null, on: 'float-accent', ink: 'float-on-accent', w: 1.5 },
  }
  for (const [context, l] of Object.entries(looks)) {
    for (const state of ['Checked', 'Unchecked']) {
      const checked = state === 'Checked'
      const c = component(`Context=${context}, State=${state}`, {
        dir: 'H',
        justify: 'CENTER',
        w: l.size,
        h: l.size,
        fill: checked ? l.on : l.ground,
        stroke: checked ? null : l.edge,
        strokeWeight: l.w,
        radius: l.r,
      })
      if (checked) add(c, checkMark(l.size === 16 ? 12 : 10, l.ink, l.size === 16 ? 1.5 : 1.25))
      variants.push(c)
    }
  }
  combine('Checkbox', variants, 'Forms', 'Chrome in forms and tables; Float shows or hides a channel in the channel list.')

  const radios = []
  for (const state of ['Selected', 'Unselected']) {
    const on = state === 'Selected'
    const c = component(`State=${state}`, { dir: 'H', justify: 'CENTER', w: 14, h: 14, fill: on ? 'accent' : 'surface-sunken', stroke: on ? null : 'border-control', radius: 999 })
    if (on) add(c, rect('Dot', 6, 6, 'on-accent', { radius: 999 }))
    radios.push(c)
  }
  combine('Radio', radios, 'Forms')

  const segments = []
  for (const state of ['Selected', 'Default']) {
    const on = state === 'Selected'
    const c = component(`State=${state}`, { dir: 'H', pad: [0, 12], h: 24, radius: 5, fill: on ? 'surface-raised' : null, stroke: on ? 'border-control' : null })
    const t = add(c, text('System', 'label', on ? 'text' : 'text-muted', { name: 'Label' }))
    textProp(c, 'Label', t)
    segments.push(c)
  }
  combine('Segment', segments, 'Forms', 'One option of a segmented control.')

  const seg = frame('Segmented control', { dir: 'H', pad: 2, radius: 7, fill: 'surface-sunken', stroke: 'border-control' })
  ;[['System', 'Selected'], ['Dark', 'Default'], ['Light', 'Default']].forEach(([label, state]) => {
    const s = add(seg, use('Segment', { State: state }, { Label: label }))
    s.name = label
  })
  await composite('SegmentedControl', seg, 'Forms', 'Picks one of two to four settings in place, like the theme in Settings.')

  const switches = []
  for (const state of ['On', 'Off']) {
    const on = state === 'On'
    const c = component(`State=${state}`, { dir: 'NONE', w: 36, h: 20, radius: 999, fill: on ? 'accent' : 'surface-sunken', stroke: on ? null : 'border-control' })
    const knob = figma.createEllipse()
    knob.name = 'Knob'
    knob.resize(14, 14)
    knob.fills = [paint(on ? 'on-accent' : 'text-muted')]
    place(c, knob, on ? 19 : 3, 3)
    switches.push(c)
  }
  combine('Switch', switches, 'Forms', 'Turns one setting on or off, applied right away (role="switch").')
}

function buildChoice() {
  const variants = []
  for (const state of ['Default', 'Selected']) {
    const on = state === 'Selected'
    const c = component(`State=${state}`, { dir: 'H', gap: 8, pad: [10, 12], w: 298, align: 'MIN', stroke: on ? 'accent' : 'hairline', fill: on ? 'selected' : 'surface', radius: 10 })
    add(c, frame('Radio slot', { dir: 'H', pad: [2, 0, 0, 0] }, [use('Radio', { State: on ? 'Selected' : 'Unselected' })]))
    const body = add(c, frame('Body', { dir: 'V', gap: 2 }), { fillW: true })
    const name = add(body, text('Kami organoids', 'body-strong', 'text', { name: 'Name' }), { fillW: true })
    const desc = add(body, text('BioTek Gen5 TIFFs named like A1ROI1_…_[Confocal DAPI 405,442]_001.tif.', 'small', 'text-muted', { name: 'Description' }), { fillW: true })
    const fitWrap = add(body, frame('Fit', { dir: 'V', pad: [4, 0, 0, 0] }), { fillW: true })
    const fit = add(fitWrap, text('12 images, all complete', 'small', on ? 'text' : 'text-muted', { name: 'Fit' }), { fillW: true })
    textProp(c, 'Name', name)
    textProp(c, 'Description', desc)
    textProp(c, 'Fit', fit)
    boolProp(c, 'Show fit', fitWrap, true)
    variants.push(c)
  }
  combine('Choice', variants, 'Forms', 'A radio card with a name and one plain sentence, for settings whose effect needs explaining. Two to six in a three-column grid; the safe, familiar option first.')
}

function buildSteps() {
  const variants = []
  for (const state of ['Done', 'Current', 'Upcoming']) {
    const c = component(`State=${state}`, { dir: 'H', gap: 8, pad: [0, 12], h: 40 })
    if (state === 'Current') setStroke(c, 'accent', 2, { bottom: 2 })
    const badge = add(c, frame('Number', {
      dir: 'H',
      justify: 'CENTER',
      w: 20,
      h: 20,
      radius: 999,
      fill: state === 'Current' ? 'accent' : null,
      stroke: state === 'Done' ? 'success' : state === 'Upcoming' ? 'border-control' : null,
    }))
    const num = add(badge, text('1', 'caption-medium', state === 'Current' ? 'on-accent' : 'text-muted', { name: 'Number' }))
    if (state === 'Done') {
      num.visible = false
      add(badge, icon('check', 12, 'success'))
    }
    const label = add(c, text('Files', 'body-medium', state === 'Upcoming' ? 'text-muted' : 'text', { name: 'Label' }))
    textProp(c, 'Number', num)
    textProp(c, 'Label', label)
    variants.push(c)
  }
  combine('Step', variants, 'Navigation', 'A numbered section of the new-project wizard and the settings dialog. Done shows a check; done steps stay clickable. Name steps with nouns the user knows.')
}

function buildNotice() {
  const tones = { Success: ['success', 'circle-check'], Warning: ['warning', 'alert-triangle'], Error: ['danger', 'alert-triangle'] }
  const samples = {
    Success: ['Exported 48 images', 'Saved to export-2026-10-11-1420 in your Results folder.'],
    Warning: ['3 patients have no threshold for GFP', 'Their GFP scores stay empty until you set one in Measurements.'],
    Error: ['Not saved', 'The project folder is read-only. Choose another folder in Settings.'],
  }
  const variants = []
  for (const [tone, [token, iconName]] of Object.entries(tones)) {
    const c = component(`Tone=${tone}`, { dir: 'H', gap: 10, pad: [10, 12], w: 560, align: 'MIN', stroke: token, fill: 'surface', radius: 10 })
    add(c, icon(iconName, 18, token))
    const body = add(c, frame('Body', { dir: 'V' }), { fillW: true })
    const title = add(body, text(samples[tone][0], 'body-strong', 'text', { name: 'Title' }), { fillW: true })
    const msg = add(body, text(samples[tone][1], 'body', 'text-muted', { name: 'Text' }), { fillW: true })
    textProp(c, 'Title', title)
    textProp(c, 'Text', msg)
    variants.push(c)
  }
  combine('Notice', variants, 'Data and feedback', 'A short message in the page: the title says what happened, the text what it means or what to do next. Warnings before a big change go above the field, not in a popup.')
}

function buildProgress() {
  const variants = []
  for (let v = 0; v <= 100; v += 5) {
    const c = component(`Value=${v}`, { dir: 'NONE', w: 120, h: 4, fill: 'hairline', radius: 999, clip: true })
    const bar = rect('Bar', Math.max(0.01, 1.2 * v), 4, 'success', { radius: 999 })
    place(c, bar, 0, 0)
    bar.constraints = { horizontal: 'SCALE', vertical: 'STRETCH' }
    if (v === 0) bar.visible = false
    variants.push(c)
  }
  combine('Progress', variants, 'Data and feedback', 'Done share in 5% steps; stretch it to any width.')
}

function buildTableCell() {
  const variants = []
  for (const context of ['Chrome', 'Float']) {
    const float = context === 'Float'
    for (const kind of ['Head', 'Body', 'Foot']) {
      for (const align of ['Start', 'End']) {
        const h = float ? 24 : 36
        const c = component(`Kind=${kind}, Align=${align}, Context=${context}`, {
          dir: 'H',
          pad: [0, float ? 6 : 10],
          w: 120,
          h,
          justify: align === 'End' ? 'MAX' : 'MIN',
          fill: kind === 'Head' ? (float ? 'float-surface' : 'surface-raised') : null,
        })
        const styleName = kind === 'Head' ? 'label' : float ? 'small' : 'body'
        const ink = kind === 'Body' ? (float ? 'float-text' : 'text') : float ? 'float-muted' : 'text-muted'
        const t = add(c, text(kind === 'Head' ? 'Area (px)' : '18 420', styleName, ink, { name: 'Text', truncate: true, align: align === 'End' ? 'RIGHT' : 'LEFT' }), { fillW: true })
        textProp(c, 'Text', t)
        variants.push(c)
      }
    }
  }
  combine('TableCell', variants, 'Data and feedback', 'A cell of the table: numbers align right with tabular figures and headers carry units. Rows draw the hairline below; a selected row fills with selected (float-accent-soft on the stage). Float inside the threshold and measurements panels.')
}

function buildRail() {
  const variants = []
  for (const state of ['Default', 'Selected']) {
    for (const done of ['Yes', 'No']) {
      const c = component(`State=${state}, Done=${done}`, { dir: 'H', gap: 8, pad: [0, 8], w: 224, h: 28, radius: 5, fill: state === 'Selected' ? 'selected' : null })
      const status = add(c, frame('Status', { dir: 'H', justify: 'CENTER', w: 16, h: 16 }))
      const dot = figma.createEllipse()
      dot.name = 'Dot'
      dot.resize(9, 9)
      dot.fills = done === 'Yes' ? [paint('success')] : []
      setStroke(dot, done === 'Yes' ? 'success' : 'text-muted', 1.5)
      add(status, dot)
      const name = add(c, text('A1ROI1', state === 'Selected' ? 'body-strong' : 'body', 'text', { name: 'Name' }), { fillW: true })
      const count = add(c, text('6', 'small', 'text-muted', { name: 'Count' }))
      textProp(c, 'Name', name)
      textProp(c, 'Count', count)
      boolProp(c, 'Show count', count, true)
      variants.push(c)
    }
  }
  combine('RailItem', variants, 'Navigation', 'An image in the rail: done is a filled dot, not done a hollow ring (a click toggles it); the count of objects shows only when there are some.')

  const g = component('Rail group', { dir: 'H', justify: 'SPACE_BETWEEN', pad: [12, 8, 4, 8], w: 224 })
  const label = add(g, text('Patient 1', 'overline', 'text-muted', { name: 'Label' }))
  const count = add(g, text('3/4', 'overline', 'text-muted', { name: 'Count' }))
  textProp(g, 'Label', label)
  textProp(g, 'Count', count)
  single('RailGroup', g, 'Navigation', 'A group heading in the image rail, like Finder\'s sidebar: the grouping value and done/total.')
}

function buildProjectRow() {
  const variants = []
  for (const state of ['Default', 'Hover']) {
    const c = component(`State=${state}`, { dir: 'H', gap: 16, pad: [10, 12], w: 640, radius: 7, fill: state === 'Hover' ? 'hover' : null })
    const left = add(c, frame('Project', { dir: 'V' }), { fillW: true })
    const name = add(left, text('Kami organoids', 'body-strong', 'text', { name: 'Name' }), { fillW: true })
    const path = add(left, text('/Volumes/Lab/Kami/2026-10-02 Gen5', 'numeric', 'text-muted', { name: 'Path', truncate: true }), { fillW: true })
    const right = add(c, frame('Progress column', { dir: 'V', gap: 4, w: 140 }))
    const done = add(right, text('5 / 12 done', 'small', 'text-muted', { name: 'Done', align: 'RIGHT' }), { fillW: true })
    const bar = add(right, use('Progress', { Value: '40' }), { fillW: true })
    bar.isExposedInstance = true
    const remove = add(c, use('IconButton', { Variant: 'Quiet', Size: 'Small' }, { Icon: ICONS.x.id }))
    remove.name = 'Remove'
    tint(remove, 'text-muted')
    remove.opacity = state === 'Hover' ? 1 : 0
    textProp(c, 'Name', name)
    textProp(c, 'Path', path)
    textProp(c, 'Done', done)
    variants.push(c)
  }
  combine('ProjectRow', variants, 'Navigation', 'A recent project on the start screen with done/total and its progress; the remove button shows on hover and says the files stay on disk.')
}

function measure(str, styleName) {
  const probe = text(str, styleName, 'text', { style: false })
  const w = probe.width
  probe.remove()
  return w
}

function buildChannelRow() {
  // C1: keys line up after the longest channel name (+4 px before the key).
  const nameWidth = Math.ceil(Math.max(...['BF', 'DAPI', 'GFP', 'TRITC'].map((n) => measure(n, 'body-medium')))) + 4
  const variants = []
  for (const state of ['Shown', 'Hidden', 'Open']) {
    const shown = state !== 'Hidden'
    const c = component(`State=${state}`, { dir: 'H', gap: 8, pad: [0, 8], h: 32, radius: 5, fill: state === 'Open' ? 'float-accent-soft' : null })
    add(c, use('Checkbox', { Context: 'Float', State: shown ? 'Checked' : 'Unchecked' }))
    const name = add(c, text('GFP', 'body-medium', shown ? 'float-text' : 'float-muted', { name: 'Name', width: nameWidth }))
    const key = add(c, use('Kbd', { Context: 'Float', Size: 'Default' }, { Key: '3' }))
    key.isExposedInstance = true
    const sw = add(c, swatch('channel-green'))
    if (!shown) sw.opacity = 0.35
    textProp(c, 'Name', name)
    variants.push(c)
  }
  combine('ChannelRow', variants, 'Image stage', 'A row of the channel list (C1): show/hide, name, key and colour; Open while its editor is out. Rows carry only the name, key and colour. Override the swatch fill per channel.')
}

function buildDockButton() {
  const looks = {
    Default: { ink: 'float-muted', label: 'label', kbd: 'Float' },
    Selected: { ink: 'float-accent', fill: 'float-accent-soft', label: 'label', kbd: 'Float' },
    Next: { ink: 'float-on-accent', fill: 'float-accent', label: 'small-strong', kbd: 'Accent' },
    Open: { ink: 'float-text', fill: 'float-hover', label: 'label', kbd: 'Float' },
    Disabled: { ink: 'float-muted', label: 'label', kbd: 'Float', opacity: 0.4 },
  }
  const variants = []
  for (const [state, l] of Object.entries(looks)) {
    const c = component(`State=${state}`, { dir: 'H', gap: 7, pad: [0, 10], h: 34, radius: 5, fill: l.fill, opacity: l.opacity })
    const ic = add(c, icon('pointer-2', 18, l.ink))
    ic.name = 'Icon'
    const label = add(c, text('Select', l.label, l.ink, { name: 'Label' }))
    const key = add(c, use('Kbd', { Context: l.kbd, Size: 'Dock' }, { Key: 'V' }))
    key.isExposedInstance = true
    const menu = add(c, icon('chevron-up', 14, l.ink))
    menu.name = 'Menu'
    swapProp(c, 'Icon', ic, ICONS['pointer-2'].id)
    textProp(c, 'Label', label)
    boolProp(c, 'Show label', label, true)
    boolProp(c, 'Show key', key, true)
    boolProp(c, 'Menu', menu, false)
    variants.push(c)
  }
  combine('DockButton', variants, 'Image stage', 'A tool or step in the dock: icon, label and key. Selected is the current tool, Next the one suggested next step (at most one), Open while its menu is out, Disabled when it can\'t run yet.')
}

function buildMenuItem() {
  const variants = []
  for (const state of ['Default', 'Checked']) {
    const on = state === 'Checked'
    const c = component(`State=${state}`, { dir: 'H', gap: 8, pad: [0, 8], w: 168, h: 28, radius: 5, fill: on ? 'float-accent-soft' : null })
    const ic = add(c, icon('sketching', 18, 'float-text'))
    ic.name = 'Icon'
    const sw = add(c, swatch('channel-green'))
    const label = add(c, text('Green', 'label', 'float-text', { name: 'Label' }), { fillW: true })
    const end = add(c, frame('End', { dir: 'H', gap: 6 }))
    const check = add(end, icon('check', 14, 'float-accent'))
    check.name = 'Check'
    check.visible = on
    const key = add(end, use('Kbd', { Context: 'Float', Size: 'Default' }, { Key: 'F' }))
    key.isExposedInstance = true
    textProp(c, 'Label', label)
    boolProp(c, 'Show icon', ic, false)
    swapProp(c, 'Icon', ic, ICONS.sketching.id)
    boolProp(c, 'Show swatch', sw, true)
    boolProp(c, 'Show key', key, false)
    variants.push(c)
  }
  combine('MenuItem', variants, 'Image stage', 'An item of a menu over the stage: an icon or a channel swatch, the label, a check on the current one and its key.')

  const button = []
  for (const state of ['Default', 'Open']) {
    const c = component(`State=${state}`, { dir: 'H', gap: 6, pad: [0, 6, 0, 8], h: 26, radius: 5, fill: 'stage', stroke: state === 'Open' ? 'float-accent' : 'float-control' })
    add(c, swatch('channel-green'))
    const name = add(c, text('Green', 'label', 'float-text', { name: 'Name' }))
    add(c, icon('chevron-down', 14, 'float-muted'))
    textProp(c, 'Name', name)
    button.push(c)
  }
  combine('ColourButton', button, 'Image stage', 'Shows a channel\'s colour by swatch and name; opens the colour menu below it. Override the swatch fill.')
}

function buildAnnotationParts() {
  const labels = []
  for (const state of ['Default', 'Selected']) {
    const on = state === 'Selected'
    const c = component(`State=${state}`, { dir: 'H', justify: 'CENTER', w: 18, h: 16, radius: 8, fill: on ? [paint('outline')] : [paint('stage', 0.75)], stroke: 'outline' })
    c.strokeAlign = 'CENTER'
    const t = add(c, text('4', 'tag', on ? 'float-on-accent' : 'float-text', { name: 'Number' }))
    textProp(c, 'Number', t)
    labels.push(c)
  }
  combine('ObjectLabel', labels, 'Annotations', 'The object\'s number beside its outline, the same as in the measurements and the export; filled when selected.')

  const clicks = []
  for (const kind of ['Include', 'Exclude']) {
    for (const theme of ['Default', 'Colour-blind safe']) {
      const safe = theme !== 'Default'
      const c = component(`Kind=${kind}, Theme=${theme}`, { dir: 'NONE', w: 16, h: 16 })
      const token = kind === 'Include' ? 'prompt-include' : 'prompt-exclude'
      const dot = figma.createEllipse()
      dot.name = 'Dot'
      dot.resize(12, 12)
      // The safe colours come from the Colour-blind safe mode when the file has
      // it, else straight from the tokens.
      const raw = hexToRgba(themed(TOKENS.color.tokens.find((t) => t.name === token).value).safe)
      dot.fills = [safe && !MODES.safe ? { type: 'SOLID', color: { r: raw.r, g: raw.g, b: raw.b } } : paint(token)]
      dot.strokes = [paint('prompt-ring')]
      dot.strokeWeight = 2
      dot.strokeAlign = 'CENTER'
      place(c, dot, 2, 2)
      if (safe) {
        const mark = shape('Mark', 16, 16, kind === 'Include' ? 'M5 8 H11 M8 5 V11' : 'M5 8 H11', { stroke: 'prompt-ring', weight: 2 })
        place(c, mark, 0, 0)
        for (const v of mark.findAll((n) => n.type === 'VECTOR')) v.strokeCap = 'ROUND'
        if (MODES.safe) c.setExplicitVariableModeForCollection(colourCollection, MODES.safe)
      }
      clicks.push(c)
    }
  }
  combine('Click', clicks, 'Annotations', 'A click for the automatic outline: inside the object (include) or outside it (exclude), plain dots with a dark ring. Colour-blind mode turns them white and orange with + and − marks.')

  const h = component('Vertex handle', { dir: 'NONE', w: 8, h: 8 })
  const knob = figma.createEllipse()
  knob.name = 'Handle'
  knob.resize(6.4, 6.4)
  knob.fills = [paint('handle')]
  knob.strokes = [paint('handle-ring')]
  knob.strokeWeight = 1.4
  knob.strokeAlign = 'CENTER'
  place(h, knob, 0.8, 0.8)
  single('VertexHandle', h, 'Annotations', 'A vertex of the selected outline, dragged to edit it.')
}

// The design system's annotation card: a kept outline, a selected one with
// its handles, and the draft being made with its clicks.
function annotationStyles() {
  const a = SAMPLES.annotation
  const card = frame('Annotation styles', { dir: 'NONE', w: a.width, h: a.height, fill: 'stage', radius: 10, clip: true })
  place(card, shape('Kept', a.width, a.height, a.kept, { stroke: 'outline', weight: 1.6, opacity: 0.9 }), 0, 0)
  place(card, shape('Selected', a.width, a.height, a.selected, { stroke: 'outline', weight: 2, fill: 'outline', fillOpacity: 0.12 }), 0, 0)
  for (const [x, y] of a.handles) place(card, use('VertexHandle'), x - 4, y - 4)
  place(card, shape('Draft', a.width, a.height, a.draft, { stroke: 'draft', weight: 1.8, dash: [6, 4] }), 0, 0)
  for (const c of a.clicks) place(card, use('Click', { Kind: c.kind === 'include' ? 'Include' : 'Exclude', Theme: 'Default' }), c.x - 8, c.y - 8)
  for (const [label, x] of [['Kept', 130], ['Selected', 360], ['Draft with clicks', 590]]) {
    const t = text(label, 'caption', 'float-muted', { align: 'CENTER', width: 160 })
    place(card, t, x - 80, 170)
  }
  shelf('Annotations', 'Annotation styles', [card], 'Kept outlines in outline at 90%; selected at 100% with a 12% fill and vertex handles; the outline being made in draft, dashed. Outline colours never match a default channel colour.', { noteWidth: 720 })
}

// ---------------------------------------------------------------------------
// Pieces shared by composites and screens
// ---------------------------------------------------------------------------

function button(label, variant = 'Default', size = 'Medium', iconName) {
  const i = use('Button', { Variant: variant, Size: size }, { Label: label })
  if (iconName) {
    setProps(i, { 'Show icon': true, Icon: ICONS[iconName].id })
    tint(i, { Default: 'text', Primary: 'on-accent', Quiet: 'text-muted', Pressed: 'text', Disabled: 'text-disabled' }[variant])
  }
  i.name = label
  return i
}

function iconButton(iconName, variant = 'Quiet', size = 'Medium', ink) {
  const i = use('IconButton', { Variant: variant, Size: size }, { Icon: ICONS[iconName].id })
  tint(i, ink || (variant === 'Quiet' ? 'text-muted' : 'text'))
  i.name = iconName
  return i
}

function textButton(label, accent) {
  const i = use('TextButton', { Variant: accent ? 'Accent' : 'Default' }, { Label: label })
  i.name = label
  return i
}

function input(kind, value, size = 'Default', context = 'Chrome') {
  const i = use('Input', { Kind: kind, Size: size, State: 'Default', Context: context }, { Value: value })
  i.name = value
  return i
}

// A chip: o.swatch (token), o.value, o.icon (icon-only when no label).
function chip(label, o = {}) {
  const i = use('Chip', { Context: o.float ? 'Float' : 'Chrome', State: o.selected ? 'Selected' : 'Default' }, {
    Label: label || 'Chip',
    'Show label': !!label,
    'Show value': o.value != null,
    Value: o.value != null ? String(o.value) : '0',
    'Show swatch': !!o.swatch,
    'Show icon': !!o.icon,
  })
  if (o.icon) setProps(i, { Icon: ICONS[o.icon].id })
  if (o.icon) tint(i, o.selected ? 'float-accent' : 'float-text')
  if (o.swatch) i.findOne((n) => n.name === 'Swatch').fills = [paint(o.swatch)]
  if (o.strongValue) {
    const v = i.findOne((n) => n.name === 'Value')
    restyle(v, 'small-strong')
    v.fills = [paint(o.float ? 'float-text' : 'text')]
  }
  if (o.h) i.resize(i.width, o.h)
  i.name = label || o.icon
  return i
}

function progress(value) {
  return use('Progress', { Value: String(Math.round(value / 5) * 5) })
}

function setProgress(instance, value) {
  setProps(nested(instance, 'Progress'), { Value: String(Math.round(value / 5) * 5) })
}

// A float panel's look: dark, translucent, blurred, on every theme.
const FLOAT = { fill: 'float-surface', stroke: 'float-hairline', radius: 10, effect: 'float' }

// A labelled form field built from the Field component; kind and value set
// its Input.
function inputField(label, kind, value, hint, width) {
  const f = use('Field', { State: 'Default' }, { Label: label, Message: hint || 'Hint', 'Show message': !!hint })
  f.name = label
  setProps(nested(f, 'Input'), { Kind: kind, Value: value })
  f.resize(width, f.height)
  f.layoutSizingVertical = 'HUG'
  return f
}

// A labelled field whose control is a row of nodes or a custom node.
function field(label, control, hint, width) {
  const f = frame(label, { dir: 'V', gap: 4, w: width })
  add(f, text(label, 'label', 'text', { name: 'Label' }), { fillW: true })
  if (Array.isArray(control)) {
    const row = add(f, frame('Controls', { dir: 'H', gap: 8 }), { fillW: true })
    add(row, control[0], { fillW: true })
    for (const c of control.slice(1)) add(row, c)
  } else {
    add(f, control, { fillW: true })
  }
  if (hint) add(f, text(hint, 'small', 'text-muted', { name: 'Hint' }), { fillW: true })
  return f
}

// A table laid out like og-table: cols are { w, num } in px of the inner
// width; cells are strings, { text, style, colour, mono, span } (a Table cell
// instance) or { nodes, fill } (a cell frame; fill: the first node takes the
// cell's width). Cells are never bare nodes: reading a property a node lacks
// throws in Figma.
function table(name, { width, cols, head, rows, foot, float = false, rowH = 36, lastRowRule = false, selected = -1 }) {
  const edge = float ? 'float-hairline' : 'hairline'
  const t = frame(name, { dir: 'V', w: width, pad: 1, stroke: edge, radius: 10, fill: float ? null : 'surface', clip: true })
  const context = float ? 'Float' : 'Chrome'

  const row = (cells, kind, ruleBelow, isSelected) => {
    const r = frame(kind === 'Head' ? 'Header' : kind === 'Foot' ? 'Footer' : 'Row', {
      dir: 'H',
      h: rowH,
      fill: kind === 'Head' ? (float ? 'float-surface' : 'surface-raised') : isSelected ? (float ? 'float-accent-soft' : 'selected') : null,
      stroke: ruleBelow || kind === 'Foot' ? edge : null,
      sides: kind === 'Foot' ? { top: 1 } : ruleBelow ? { bottom: 1 } : null,
    })
    add(t, r, { fillW: true })
    let col = 0
    for (const cell of cells) {
      const span = cell && cell.span ? cell.span : 1
      const spec = cols[col]
      const w = cols.slice(col, col + span).reduce((s, c) => s + c.w, 0)
      if (typeof cell === 'string' && cell !== '' || (cell && cell.text != null)) {
        const s = typeof cell === 'string' ? { text: cell } : cell
        const c = add(r, use('TableCell', { Kind: kind, Align: spec.num ? 'End' : 'Start', Context: context }, { Text: s.text }))
        c.resize(w, rowH)
        c.fills = []
        const label = c.findOne((n) => n.type === 'TEXT')
        if (s.colour) label.fills = [paint(s.colour)]
        if (s.mono) restyle(label, 'numeric')
        else if (s.style) restyle(label, s.style)
      } else {
        const c = add(r, frame('Cell', { dir: 'H', gap: 6, pad: [0, float ? 6 : 10], w, h: rowH, justify: spec.num ? 'MAX' : 'MIN' }))
        if (cell && cell.nodes) cell.nodes.forEach((n, i) => add(c, n, { fillW: !!cell.fill && i === 0 }))
      }
      col += span
    }
    return r
  }

  if (head) row(head, 'Head', true)
  rows.forEach((cells, i) => row(cells, 'Body', lastRowRule || i < rows.length - 1 || !!foot, i === selected))
  if (foot) row(foot, 'Foot', false)
  return t
}

// ---------------------------------------------------------------------------
// Composite components: panels, bars and dialogs made of instances
// ---------------------------------------------------------------------------

function stageHint(before, key, after) {
  const h = frame('Stage hint', Object.assign({ dir: 'H', gap: 8, pad: [6, 12] }, FLOAT, { radius: 999 }))
  add(h, text(before, 'small', 'float-text', { name: 'Before' }))
  add(h, use('Kbd', { Context: 'Float', Size: 'Default' }, { Key: key }))
  add(h, text(after, 'small', 'float-text', { name: 'After' }))
  return { h }
}

async function buildStageHint() {
  const { h } = stageHint('Press', 'S', 'to outline the organoid')
  const comp = await composite('StageHint', h, 'Data and feedback', 'One sentence at the top centre of the stage saying the next step of the current tool; it never takes pointer events.')
  textProp(comp, 'Before', comp.findOne((n) => n.name === 'Before'))
  textProp(comp, 'After', comp.findOne((n) => n.name === 'After'))
  comp.findOne((n) => n.type === 'INSTANCE' && n.name === 'Kbd').isExposedInstance = true
}

function topBar() {
  const bar = frame('Top bar', { dir: 'H', gap: 12, pad: [0, 12], w: SCREEN_W, h: 44, fill: 'surface', stroke: 'hairline', sides: { bottom: 1 } })
  add(bar, button('Projects', 'Quiet', 'Small', 'chevron-left'))
  add(bar, text('Kami organoids', 'body-strong', 'text', { name: 'Project' }))
  const pager = add(bar, frame('Pager', { dir: 'H', gap: 2 }))
  add(pager, iconButton('chevron-left'))
  add(pager, frame('Image', { dir: 'H', pad: [0, 6] }, [text('A1ROI1', 'body-strong', 'text')]))
  add(pager, iconButton('chevron-right'))
  const meta = add(bar, frame('Fields', { dir: 'H', gap: 12 }))
  for (const [k, v] of [['sample', 'A1'], ['treatment', 'A'], ['patient', '1'], ['roi', 'ROI1']]) {
    add(meta, frame(k, { dir: 'H', gap: 4, align: 'BASELINE' }, [text(k, 'small', 'text-muted'), text(v, 'label', 'text')]))
  }
  add(bar, grow())
  add(bar, frame('Save state', { dir: 'H', gap: 6 }, [icon('check', 14, 'text-muted'), text('Saved', 'small', 'text-muted')]))
  add(bar, frame('Panels', { dir: 'H', gap: 4 }, [button('Thresholds', 'Quiet', 'Medium', 'chart-histogram'), button('Measurements', 'Pressed', 'Medium', 'table')]))
  add(bar, button('Settings…'))
  add(bar, button('Export…', 'Primary'))
  return bar
}

function imageRail() {
  const rail = frame('Image rail', { dir: 'V', pad: 8, w: 240, fill: 'surface', stroke: 'hairline', sides: { right: 1 } })
  const head = add(rail, frame('Progress', { dir: 'V', gap: 6, pad: [4, 6, 8, 6] }), { fillW: true })
  add(head, frame('Done', { dir: 'H', justify: 'SPACE_BETWEEN' }, [text('5 of 12 done', 'body-strong', 'text'), text('42%', 'body', 'text-muted')]), { fillW: true })
  add(head, progress(42), { fillW: true })
  add(head, input('Search', 'Filter images'), { fillW: true })
  add(head, frame('Unfinished only', { dir: 'H', gap: 8 }, [use('Checkbox', { Context: 'Chrome', State: 'Unchecked' }), text('Unfinished only', 'body', 'text-muted')]))

  const groups = [
    ['Patient 1', '3/4', [['A1ROI1', 'No', '6', true], ['A1ROI2', 'Yes', '8'], ['B1ROI1', 'Yes', '5'], ['B1ROI2', 'Yes', '7']]],
    ['Patient 2', '2/4', [['A2ROI1', 'Yes', '9'], ['A2ROI2', 'Yes', '6'], ['B2ROI1', 'No'], ['B2ROI2', 'No']]],
    ['Patient 3', '0/4', [['A3ROI1', 'No'], ['A3ROI2', 'No'], ['B3ROI1', 'No'], ['B3ROI2', 'No']]],
  ]
  for (const [label, count, items] of groups) {
    add(rail, use('RailGroup', {}, { Label: label, Count: count }), { fillW: true })
    for (const [name, done, objects, selected] of items) {
      const item = use('RailItem', { State: selected ? 'Selected' : 'Default', Done: done }, { Name: name, Count: objects || '0', 'Show count': !!objects })
      item.name = name
      add(rail, item, { fillW: true })
    }
  }
  return rail
}

function measurementsPanel() {
  const panel = frame('Measurements panel', Object.assign({ dir: 'V', gap: 12, pad: 12, w: 280 }, FLOAT))
  const title = add(panel, frame('Title', { dir: 'H', justify: 'SPACE_BETWEEN' }), { fillW: true })
  add(title, frame('Name', { dir: 'H', gap: 4, align: 'BASELINE' }, [text('Measurements', 'body-strong', 'float-text'), text('· A1ROI1', 'body', 'float-muted', { name: 'Image' })]))
  const tools = add(title, frame('Tools', { dir: 'H', gap: 2 }))
  add(tools, textButton('Copy'))
  add(tools, iconButton('x', 'Quiet', 'Small', 'float-muted'))
  const rows = [
    ['1', '11 008', '41.27', '3.12'],
    ['2', '6 580', '18.64', '1.08'],
    ['3', '19 461', '52.90', '6.45'],
    ['4', '6 142', '7.83', '0.42'],
    ['5', '13 913', '29.15', '12.71'],
    ['6', '9 751', '35.48', '2.36'],
  ]
  add(panel, table('Objects', {
    width: 256,
    float: true,
    rowH: 24,
    cols: [{ w: 44 }, { w: 78, num: true }, { w: 66, num: true }, { w: 66, num: true }],
    head: ['#', 'Area (px)', 'GFP', 'TRITC'],
    rows,
    foot: ['Mean', '11 143', '30.88', '4.36'],
  }))
  return panel
}

function channelList() {
  const list = frame('Channel list', Object.assign({ dir: 'V', gap: 2, pad: 6 }, FLOAT))
  const channels = [
    ['BF', '1', 'channel-brightfield', false],
    ['DAPI', '2', 'channel-nuclei', true],
    ['GFP', '3', 'channel-green', true],
    ['TRITC', '4', 'channel-red', false],
  ]
  for (const [name, key, colour, shown] of channels) {
    const row = add(list, use('ChannelRow', { State: shown ? 'Shown' : 'Hidden' }, { Name: name }))
    row.name = name
    setChannelRow(row, key, colour)
  }
  return list
}

function setChannelRow(row, key, colour) {
  setProps(nested(row, 'Kbd'), { Key: key })
  row.findOne((n) => n.name === 'Swatch').fills = [paint(colour)]
}

function menu(name, width, items) {
  const m = frame(name, Object.assign({ dir: 'V', gap: 1, pad: 4, w: width }, FLOAT, { effect: 'menu-float' }))
  for (const it of items) {
    if (it === '-') {
      add(m, frame('Separator', { dir: 'V', pad: [3, 4] }, [fillW(rect('Line', 10, 1, 'float-hairline'))]), { fillW: true })
      continue
    }
    const props = { Label: it.label, 'Show swatch': !!it.swatch, 'Show icon': !!it.icon, 'Show key': !!it.key }
    if (it.icon) props.Icon = ICONS[it.icon].id
    const i = add(m, use('MenuItem', { State: it.checked ? 'Checked' : 'Default' }, props), { fillW: true })
    i.name = it.label
    if (it.swatch) i.findOne((n) => n.name === 'Swatch').fills = [paint(it.swatch)]
    if (it.key) setProps(nested(i, 'Kbd'), { Key: it.key })
    // Swapping the icon renames its layer, so tint the whole item and then
    // give the check back its accent.
    if (it.icon) {
      tint(i, 'float-text')
      tint(i.findOne((n) => n.name === 'Check'), 'float-accent')
    }
  }
  return m
}

async function buildMenus() {
  await composite('ColourMenu', menu('Colour menu', 168, [
    { label: 'Blue', swatch: 'channel-nuclei' },
    { label: 'Green', swatch: 'channel-green', checked: true },
    { label: 'Red', swatch: 'channel-red' },
    { label: 'Magenta', swatch: 'channel-far-red' },
    { label: 'Grey', swatch: 'channel-brightfield' },
    '-',
    { label: 'Custom colour…' },
  ]), 'Image stage', 'The channel colours by name with a check on the current one, then the system colour picker. Drops down below the colour button.')
  await composite('DrawMenu', menu('Draw menu', 200, [
    { label: 'Freehand', icon: 'sketching', key: 'F', checked: true },
    { label: 'Polygon', icon: 'polygon', key: 'P' },
  ]), 'Image stage', 'Opens above the drawing tool in the dock: Freehand and Polygon with their keys. F and P still pick a tool directly.')
  await composite('ChannelMenu', menu('Channel menu', 168, [
    { label: 'BF', swatch: 'channel-brightfield' },
    { label: 'DAPI', swatch: 'channel-nuclei', checked: true },
    { label: 'GFP', swatch: 'channel-green' },
    { label: 'TRITC', swatch: 'channel-red' },
  ]), 'Image stage', 'Opens above Auto-outline\'s channel in the dock: the image\'s channels, the one the model looks at checked.')
}

function dockButton(state, label, iconName, key, menuChevron) {
  const b = use('DockButton', { State: state }, { Label: label, Icon: ICONS[iconName].id, Menu: !!menuChevron })
  b.name = label
  setDockButton(b, state, key)
  return b
}

function setDockButton(b, state, key) {
  setProps(nested(b, 'Kbd'), { Key: key })
  tint(b, { Default: 'float-muted', Selected: 'float-accent', Next: 'float-on-accent', Open: 'float-text', Disabled: 'float-muted' }[state])
}

function dockSeparator() {
  return frame('Separator', { dir: 'H', pad: [0, 4] }, [rect('Line', 1, 20, 'float-hairline')])
}

function dock() {
  const d = frame('Dock', Object.assign({ dir: 'H', gap: 2, pad: 4 }, FLOAT))
  add(d, dockButton('Default', 'Select', 'pointer-2', 'V'))
  const auto = add(d, frame('Auto-outline group', { dir: 'H', radius: 5, fill: 'float-accent-soft' }))
  const tool = add(auto, dockButton('Selected', 'Auto-outline', 'click', 'A'))
  tool.fills = []
  add(auto, rect('Divider', 1, 18, 'float-accent', { opacity: 0.3 }))
  add(auto, frame('Model channel', { dir: 'H', gap: 6, pad: [0, 8], h: 34, radius: 5 }, [
    swatch('channel-nuclei'),
    text('DAPI', 'label', 'float-accent'),
    icon('chevron-up', 14, 'float-accent'),
  ]))
  add(d, dockButton('Default', 'Freehand', 'sketching', 'F', true))
  add(d, dockSeparator())
  add(d, dockButton('Next', 'Outline', 'wand', 'S'))
  add(d, dockButton('Disabled', 'Keep', 'check', 'C'))
  add(d, dockSeparator())
  const done = add(d, dockButton('Default', 'Done', 'chevrons-right', 'N'))
  // Undo and redo float just above Done, at its width and height.
  const pill = frame('Undo and redo', Object.assign({ dir: 'H', w: done.width, h: 34 }, FLOAT))
  add(pill, frame('Undo', { dir: 'H', justify: 'CENTER', h: 32, radius: 5 }, [icon('arrow-back-up', 18, 'float-muted')]), { fillW: true })
  add(pill, rect('Divider', 1, 18, 'float-hairline'))
  add(pill, frame('Redo (disabled)', { dir: 'H', justify: 'CENTER', h: 32, radius: 5, opacity: 0.4 }, [icon('arrow-forward-up', 18, 'float-muted')]), { fillW: true })
  add(d, pill, { abs: { x: done.x, y: -14 - 34 } })
  return d
}

function channelEditor() {
  const s = SAMPLES.contrast
  const e = frame('Channel editor', Object.assign({ dir: 'V', gap: 10, pad: [10, 12, 12, 12], w: 248 }, FLOAT))
  const title = add(e, frame('Title', { dir: 'H', justify: 'SPACE_BETWEEN', h: 24 }), { fillW: true })
  add(title, text('GFP', 'body-strong', 'float-text', { name: 'Channel' }))
  const close = add(title, iconButton('x', 'Quiet', 'Small', 'float-muted'))
  close.name = 'Close'
  const row = add(e, frame('Colour', { dir: 'H', justify: 'SPACE_BETWEEN' }), { fillW: true })
  add(row, use('ColourButton', { State: 'Default' }, { Name: 'Green' }))
  add(row, frame('Window', { dir: 'H', gap: 2 }, [textButton('Auto', true), textButton('Reset')]))
  // Contrast: the channel's pixel values in its colour, dimmed outside the
  // window; the window's edges are the handles.
  const plot = add(e, frame('Contrast', { dir: 'NONE', w: s.width, h: s.height, fill: 'stage', stroke: 'float-hairline', radius: 5, clip: true }))
  place(plot, shape('Pixels', s.width, s.height, pointsPath(s.area, true), { fill: 'channel-green', fillOpacity: 0.3 }), 0, 0)
  place(plot, shape('Pixels line', s.width, s.height, pointsPath(s.line), { stroke: 'channel-green', weight: 1.5 }), 0, 0)
  place(plot, shape('Below window', s.width, s.height, rectPath(0, 0, s.low, s.height), { fill: 'stage', fillOpacity: 0.65 }), 0, 0)
  place(plot, shape('Above window', s.width, s.height, rectPath(s.high, 0, s.width - s.high, s.height), { fill: 'stage', fillOpacity: 0.65 }), 0, 0)
  place(plot, shape('Low handle', s.width, s.height, `M${s.low} 0 V${s.height}`, { stroke: 'float-text', weight: 2 }), 0, 0)
  place(plot, shape('High handle', s.width, s.height, `M${s.high} 0 V${s.height}`, { stroke: 'float-text', weight: 2 }), 0, 0)
  const fields = add(e, frame('Low and high', { dir: 'H', gap: 8 }), { fillW: true })
  for (const [label, value] of [['Low', '180'], ['High', '5859']]) {
    const f = add(fields, frame(label, { dir: 'V', gap: 4 }), { fillW: true })
    add(f, text(label, 'small', 'float-muted'))
    add(f, input('Text', value, 'Default', 'Float'), { fillW: true })
  }
  add(e, text('Applies to every image. Drag the handles or type the values.', 'small', 'float-muted', { name: 'Note' }), { fillW: true })
  return e
}

function thresholdPanel() {
  const s = SAMPLES.threshold
  const p = frame('Threshold panel', Object.assign({ dir: 'V', gap: 12, pad: 12, w: 280 }, FLOAT))
  const title = add(p, frame('Title', { dir: 'H', justify: 'SPACE_BETWEEN' }), { fillW: true })
  add(title, text('Thresholds for patient 1', 'body-strong', 'float-text', { name: 'Scope' }))
  add(title, iconButton('x', 'Quiet', 'Small', 'float-muted'))
  add(p, frame('Channels', { dir: 'H', gap: 6 }, [
    chip('GFP', { float: true, swatch: 'channel-green', value: 75 }),
    chip('TRITC', { float: true, selected: true, swatch: 'channel-red', value: 37 }),
  ]))
  const section = add(p, frame('Histogram', { dir: 'V', gap: 6 }), { fillW: true })
  const plot = add(section, frame('Plot', { dir: 'NONE', w: s.width, h: s.height, fill: 'stage', stroke: 'float-hairline', radius: 5, clip: true }))
  place(plot, shape('Image', s.width, s.height, pointsPath(s.image, true), { fill: 'float-muted', fillOpacity: 0.55 }), 0, 0)
  place(plot, shape('Counted', s.width, s.height, pointsPath(s.counted, true), { fill: { raw: HIGHLIGHT }, fillOpacity: 0.5 }), 0, 0)
  place(plot, shape('Objects', s.width, s.height, pointsPath(s.objects), { stroke: 'channel-red', weight: 1.25 }), 0, 0)
  place(plot, shape('Cutoff', s.width, s.height, `M${s.cutoffX} 0 V${s.height}`, { stroke: { raw: HIGHLIGHT }, weight: 1.5 }), 0, 0)
  add(section, frame('Axis', { dir: 'H', justify: 'SPACE_BETWEEN' }, [text('0', 'caption', 'float-muted'), text('255', 'caption', 'float-muted')]), { fillW: true })
  add(p, frame('Auto', { dir: 'H', gap: 6 }, [
    text('Auto', 'small', 'float-muted'),
    chip('Otsu', { float: true, value: 13, strongValue: true }),
    chip('Triangle', { float: true, value: 26, strongValue: true }),
  ]))
  add(p, richText(['At or above ', { strong: '37' }, ': ', { strong: '0.3%' }, ' of the image, ', { strong: '3.4%' }, ' of the object pixels'], 'small', 'float-muted', 'small-strong', 'float-text', { name: 'Share' }), { fillW: true })
  const cutoff = add(p, frame('Cutoff', { dir: 'H', gap: 6 }), { fillW: true })
  const fieldRow = add(cutoff, frame('Field', { dir: 'H', gap: 8 }), { fillW: true })
  add(fieldRow, text('TRITC', 'label', 'float-text', { name: 'Channel' }))
  // The cutoff field is big enough to type in: 15 px figures.
  const value = add(fieldRow, input('Text', '37', 'Default', 'Float'))
  value.resize(96, 30)
  const figures = value.findOne((n) => n.type === 'TEXT')
  figures.fontSize = 15
  figures.lineHeight = { value: 20, unit: 'PIXELS' }
  add(cutoff, chip('Log', { float: true, h: 30 }))
  add(cutoff, chip(null, { float: true, selected: true, icon: 'eye', h: 30 }))
  const all = add(p, frame('All thresholds', { dir: 'V', gap: 6 }), { fillW: true })
  add(all, frame('Summary', { dir: 'H', gap: 4 }, [icon('chevron-down', 14, 'float-text'), text('All thresholds', 'small-strong', 'float-text')]))
  const headCell = (name, colour) => ({ nodes: [swatch(colour, 'dot'), text(name, 'label', 'float-muted')] })
  const field = (v) => {
    const i = input('Text', v, 'Compact', 'Float')
    i.resize(64, 26)
    return { nodes: [i] }
  }
  add(all, table('Thresholds', {
    width: 256,
    float: true,
    rowH: 34,
    cols: [{ w: 70 }, { w: 92 }, { w: 92 }],
    head: ['Patient', headCell('GFP', 'channel-green'), headCell('TRITC', 'channel-red')],
    rows: [
      [{ text: '1', colour: 'float-accent', style: 'small-strong' }, field('75'), field('37')],
      ['2', field('35'), field('30')],
      ['3', field('41'), field('25')],
    ],
  }), { fillW: true })
  return p
}

function dialogFrame(name, width, title) {
  const d = frame(name, { dir: 'V', w: width, fill: 'surface-raised', stroke: 'hairline', radius: 10, effect: 'dialog', clip: true })
  add(d, frame('Header', { dir: 'V', pad: [16, 20, 0, 20] }, [text(title, 'heading', 'text', { name: 'Title' })]), { fillW: true })
  return d
}

function dialogFooter(d, note, actions) {
  const f = add(d, frame('Footer', { dir: 'H', gap: 8, pad: [12, 20], stroke: 'hairline', sides: { top: 1 } }), { fillW: true })
  if (note) add(f, text(note, 'small', 'text-muted'))
  add(f, grow())
  for (const a of actions) add(f, a)
}

function projectDialog() {
  const d = dialogFrame('Dialog', 620, 'Project settings')
  const steps = add(d, frame('Steps', { dir: 'V', pad: [8, 20, 0, 20] }), { fillW: true })
  const row = add(steps, frame('Steps', { dir: 'H', gap: 4, pad: [0, 0, 1, 0], stroke: 'hairline', sides: { bottom: 1 } }), { fillW: true })
  ;[['Files', 'Upcoming'], ['Channels', 'Current'], ['Measurement', 'Upcoming']].forEach(([label, state], i) => {
    const s = add(row, use('Step', { State: state }, { Label: label, Number: String(i + 1) }))
    s.name = label
  })
  const body = add(d, frame('Body', { dir: 'V', gap: 16, pad: [16, 20] }), { fillW: true })
  add(body, use('Notice', { Tone: 'Warning' }, { Title: 'Renaming a channel reopens the project', Text: 'Your outlines stay. Thresholds move to the new channel name.' }), { fillW: true })
  const f = add(body, inputField('Name for “gfp” files', 'Text', 'GFP', null, 300), { fillW: true })
  f.name = 'Field'
  dialogFooter(d, null, [button('Cancel', 'Quiet'), button('Save and reopen', 'Primary')])
  return d
}

function appSettings() {
  const d = dialogFrame('App settings', 520, 'Settings')
  const body = add(d, frame('Body', { dir: 'V', gap: 16, pad: [16, 20] }), { fillW: true })
  const theme = add(body, frame('Theme', { dir: 'H', gap: 24, align: 'MIN' }), { fillW: true })
  const themeText = add(theme, frame('Text', { dir: 'V', gap: 2 }), { fillW: true })
  add(themeText, text('Theme', 'label', 'text'), { fillW: true })
  add(themeText, text('The image area stays dark in every theme.', 'small', 'text-muted'), { fillW: true })
  add(theme, use('SegmentedControl'))
  const cb = add(body, frame('Colour-blind friendly colours', { dir: 'H', gap: 24, align: 'MIN' }), { fillW: true })
  const cbText = add(cb, frame('Text', { dir: 'V', gap: 2 }), { fillW: true })
  add(cbText, text('Colour-blind friendly colours', 'label', 'text'), { fillW: true })
  add(cbText, text('Clicks on the image use white and orange with + and − marks instead of green and red. New channels use magenta instead of red.', 'small', 'text-muted'), { fillW: true })
  const compare = add(cbText, frame('Compare', { dir: 'H', gap: 16, pad: [6, 10], radius: 5, fill: 'stage' }))
  for (const [theme2, label] of [['Default', 'Off'], ['Colour-blind safe', 'On']]) {
    add(compare, frame(label, { dir: 'H', gap: 4 }, [
      use('Click', { Kind: 'Include', Theme: theme2 }),
      use('Click', { Kind: 'Exclude', Theme: theme2 }),
      text(label, 'small', 'float-muted'),
    ]))
  }
  add(cb, use('Switch', { State: 'On' }))
  dialogFooter(d, 'Changes apply right away.', [button('Done', 'Primary')])
  return d
}

async function buildComposites() {
  await buildStageHint()
  await composite('TopBar', topBar(), 'Navigation', 'The workspace header: back to projects, the project, the image with previous/next, every field of the grouping, save state, the panel toggles (Pressed when open) and Export.')
  await composite('ImageRail', imageRail(), 'Navigation', 'The project\'s images grouped by a field, with progress, a filter and Unfinished only.')
  await composite('Dock', dock(), 'Image stage', 'Tools, then the steps to outline, keep and move on. Auto-outline shares one highlighted button with its channel; undo and redo float above Done.')
  await composite('ChannelList', channelList(), 'Image stage', 'Shows and hides the channels; only as wide as its rows, keys lined up after the longest name. A click on a row opens its editor beside the list.')
  await composite('ChannelEditor', channelEditor(), 'Panels', 'A channel\'s colour and contrast, in its own panel left of the list, top aligned. Auto fits the window to this image; Reset shows the whole range of the pixel type.')
  await composite('MeasurementsPanel', measurementsPanel(), 'Panels', 'The open image\'s objects and scores, like ImageJ\'s Results table (M). Rows number objects as the export does; Copy puts the table on the clipboard for Excel.')
  await composite('ThresholdPanel', thresholdPanel(), 'Panels', 'Each measured channel\'s cutoff for the open image\'s scope value, one channel at a time, as in ImageJ\'s Threshold dialog (T). Click or drag the histogram, type the value or pick Otsu or Triangle; the eye toggles the live highlight.')
  await composite('Dialog', projectDialog(), 'Overlays', 'Settings and confirmations over the workspace: header, optional steps, body, then Cancel and the primary action, which says what will happen.')
  await composite('AppSettings', appSettings(), 'Overlays', 'The app-wide Settings (⌘,): theme and colour-blind friendly colours, applied right away.')
}

async function buildLibrary(parent) {
  buildLibraryFrame(parent)
  buildIcons()
  buildKbd()
  buildButtons()
  buildChip()
  buildInput()
  await buildToggles()
  buildChoice()
  buildSteps()
  buildNotice()
  buildProgress()
  buildTableCell()
  buildRail()
  buildProjectRow()
  buildChannelRow()
  buildDockButton()
  buildMenuItem()
  buildAnnotationParts()
  await settle()
  await buildMenus()
  await buildComposites()
  annotationStyles()
  await settle()
  return library
}

// ---------------------------------------------------------------------------
// Foundations: the tokens shown as a reference
// ---------------------------------------------------------------------------

function hexOf(token) {
  const v = themed(token.value)
  const short = (h) => h.toLowerCase()
  return v.light !== v.dark ? `${short(v.dark)} · light ${short(v.light)}` : short(v.dark)
}

function buildFoundations(parent) {
  const f = frame(FOUNDATIONS_NAME, { dir: 'V', gap: 64, pad: 64, w: 1232, fill: 'window', radius: 10 })
  add(parent, f)
  const head = add(f, frame('Header', { dir: 'V', gap: 4 }), { fillW: true })
  add(head, text('Organoid', 'display', 'text'))
  add(head, text('The design system of the Organoid app: tokens, components and the rules behind them. The image comes first, the next step is always obvious, and nothing surprises someone who has used Fiji, QuPath, napari or ZEN on a Mac.', 'body', 'text-muted'), { fillW: true })

  const principles = add(f, frame('Principles', { dir: 'V', gap: 16 }), { fillW: true })
  add(principles, text('Principles', 'title', 'text'))
  PRINCIPLES.forEach(([name, body], i) => {
    const p = add(principles, frame(name, { dir: 'V', gap: 2 }), { fillW: true })
    add(p, text(`${i + 1}. ${name}`, 'body-strong', 'text'), { fillW: true })
    add(p, text(body.replace(/`/g, ''), 'body', 'text-muted'), { fillW: true })
  })

  const colour = add(f, frame('Colour', { dir: 'V', gap: 24 }), { fillW: true })
  add(colour, text('Colour', 'title', 'text'))
  add(colour, text('Variables in the Organoid colour collection (Dark, Light, Colour-blind safe). The stage and everything floating on it use the stage tokens, the same in every theme; channel colours appear only where a channel is meant.', 'body', 'text-muted'), { fillW: true })
  for (const [group, title] of [['chrome', 'Chrome'], ['stage', 'Stage and annotations'], ['channel', 'Channels']]) {
    add(colour, text(title, 'overline', 'text-muted'))
    const grid = add(colour, frame(title, { dir: 'H', gap: 16, w: 1104, wrap: 24, align: 'MIN' }))
    grid.layoutSizingVertical = 'HUG'
    for (const token of TOKENS.color.tokens.filter((t) => colorGroup(t.name) === group)) {
      const card = add(grid, frame(token.name, { dir: 'V', gap: 6, w: 264 }))
      const sample = add(card, frame('Sample', { dir: 'V', h: 56, radius: 7, fill: 'stage', stroke: 'hairline', clip: true }), { fillW: true })
      add(sample, frame('Colour', { dir: 'V', fill: token.name }), { fillW: true, fillH: true })
      add(card, text(token.name, 'label', 'text', { name: 'Name' }), { fillW: true })
      add(card, text(hexOf(token), 'numeric', 'text-muted', { name: 'Value' }), { fillW: true })
      add(card, text(token.usage.replace(/`/g, ''), 'small', 'text-muted', { name: 'Usage' }), { fillW: true })
    }
  }

  const type = add(f, frame('Type', { dir: 'V', gap: 16 }), { fillW: true })
  add(type, text('Type', 'title', 'text'))
  add(type, text('The system font (San Francisco on macOS) for the interface, the system mono for paths, patterns and raw values. Body (13 px) is the default; caption (11 px) is the floor.', 'body', 'text-muted'), { fillW: true })
  for (const spec of typeSpecs()) {
    const row = add(type, frame(spec.name, { dir: 'H', gap: 24, align: 'BASELINE' }), { fillW: true })
    add(row, text(spec.name, 'label', 'text-muted', { name: 'Name', width: 140 }))
    // Key glyphs like ⌘ may be missing from the mono font; show a letter.
    const sample = spec.name === 'key' ? 'S' : spec.sample || spec.usage.replace(/\.$/, '')
    add(row, text(sample, spec.name, 'text', { name: 'Sample' }), { fillW: true })
    add(row, text(`${px(spec.fontSize)}/${px(spec.lineHeight)} · ${spec.fontWeight}${spec.family === 'mono' ? ' · mono' : ''}`, 'numeric', 'text-muted', { name: 'Spec' }))
  }

  const scales = add(f, frame('Space, radius and size', { dir: 'H', gap: 64, align: 'MIN' }), { fillW: true })
  const bars = (title, tokens, fillToken) => {
    const col = add(scales, frame(title, { dir: 'V', gap: 10 }))
    add(col, text(title, 'title', 'text'))
    for (const t of tokens) {
      const row = add(col, frame(t.name, { dir: 'H', gap: 12 }))
      add(row, text(t.name, 'label', 'text', { width: 110 }))
      add(row, text(t.value, 'numeric', 'text-muted', { width: 52 }))
      add(row, rect('Bar', Math.min(px(t.value), 280), 12, fillToken, { radius: 2 }))
    }
  }
  bars('Space', TOKENS.spacing.tokens, 'accent')
  bars('Size', TOKENS.size.tokens, 'border-control')
  const radii = add(scales, frame('Radius', { dir: 'V', gap: 10 }))
  add(radii, text('Radius', 'title', 'text'))
  const squares = add(radii, frame('Squares', { dir: 'H', gap: 20, align: 'MIN' }))
  for (const t of TOKENS.radius.tokens) {
    const cell = add(squares, frame(t.name, { dir: 'V', gap: 6 }))
    add(cell, frame('Shape', { dir: 'V', w: 64, h: 64, radius: Math.min(px(t.value), 32), fill: 'surface', stroke: 'border-control' }))
    add(cell, text(t.name, 'label', 'text'))
    add(cell, text(t.value, 'numeric', 'text-muted'))
  }

  const depth = add(f, frame('Depth', { dir: 'V', gap: 16 }), { fillW: true })
  add(depth, text('Depth', 'title', 'text'))
  add(depth, text('Chrome is flat: regions are separated by hairlines. Only floating things cast a shadow, and floating panels also blur what is behind them.', 'body', 'text-muted'), { fillW: true })
  const cards = add(depth, frame('Shadows', { dir: 'H', gap: 40, pad: 40, radius: 10, fill: 'stage' }))
  for (const [key, label] of [['float', 'shadow-float'], ['menu', 'shadow-menu'], ['dialog', 'shadow-dialog']]) {
    add(cards, frame(label, { dir: 'V', justify: 'CENTER', align: 'CENTER', w: 200, h: 96, radius: 10, fill: key === 'float' ? 'float-surface' : 'surface-raised', stroke: key === 'float' ? 'float-hairline' : 'hairline', effect: key }, [text(label, 'label', key === 'float' ? 'float-text' : 'text')]))
  }
  return f
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

const CONTENT_W = 920 // the wizard column, 968 less 24 px each side
const COL = (CONTENT_W - 24) / 3 // one of three grid columns, 12 px apart
const WIDE = COL * 2 + 12

function section(title, lede, children) {
  const s = frame(title, { dir: 'V', gap: 12 })
  if (lede) {
    const head = add(s, frame('Heading', { dir: 'V', gap: 6 }), { fillW: true })
    add(head, text(title, 'heading', 'text'), { fillW: true })
    add(head, text(lede, 'body', 'text-muted', { name: 'Lede' }), { fillW: true })
  } else {
    add(s, text(title, 'heading', 'text'), { fillW: true })
  }
  for (const c of children) {
    const [node, o] = Array.isArray(c) ? c : [c, {}]
    add(s, node, Object.assign({ fillW: true }, o))
  }
  return s
}

function grid(rows) {
  const g = frame('Grid', { dir: 'V', gap: 16 })
  for (const cells of rows) {
    const r = add(g, frame('Row', { dir: 'H', gap: 12, align: 'MIN' }))
    for (const c of cells) add(r, c)
  }
  return g
}

function wizard(name, current, footer) {
  const root = frame(name, { dir: 'V', w: SCREEN_W, h: SCREEN_H, fill: 'window', clip: true, align: 'CENTER' })

  const head = add(root, frame('Header', { dir: 'V', pad: [24, 0, 0, 0], align: 'CENTER' }), { fillW: true })
  const headInner = add(head, frame('Header column', { dir: 'V', gap: 12, w: 968, pad: [0, 24] }))
  const titleRow = add(headInner, frame('Title', { dir: 'H', gap: 12, align: 'BASELINE' }))
  add(titleRow, text('New project', 'title', 'text'))
  add(titleRow, text('/Volumes/Lab/Kami/2026-10-02 Gen5 · 48 files', 'numeric', 'text-muted', { name: 'Folder' }))
  // The rule sits under the tabs (1 px of padding), as the list's border does.
  const steps = add(headInner, frame('Steps', { dir: 'H', gap: 4, pad: [0, 0, 1, 0], stroke: 'hairline', sides: { bottom: 1 } }), { fillW: true })
  ;['Files', 'Channels', 'Measurement', 'Project'].forEach((label, i) => {
    const state = i < current ? 'Done' : i === current ? 'Current' : 'Upcoming'
    const s = add(steps, use('Step', { State: state }, { Label: label, Number: String(i + 1) }))
    s.name = label
  })

  const body = add(root, frame('Body', { dir: 'V', pad: [24, 0], align: 'CENTER', clip: true }), { fillW: true, fillH: true })
  const form = add(body, frame('Form', { dir: 'V', gap: 32, w: 968, pad: [0, 24] }))

  const foot = add(root, frame('Footer', { dir: 'V', h: 57, align: 'CENTER', fill: 'surface', stroke: 'hairline', sides: { top: 1 }, pad: [1, 0, 0, 0] }), { fillW: true })
  const actions = add(foot, frame('Actions', { dir: 'H', gap: 8, w: 968, h: 56, pad: [0, 24] }))
  add(actions, text(footer.status, 'body', 'text-muted', { name: 'Status' }))
  add(actions, grow())
  add(actions, button('Cancel', 'Quiet'))
  if (footer.back) add(actions, button('Back'))
  add(actions, button(footer.next, 'Primary', 'Medium', footer.nextIcon))

  return { root, form }
}

function outlinesOverlay() {
  const polys = STAGE.outlines
    .map((pts) => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#8EE2FA" stroke-width="1.5"/>`)
    .join('')
  const svg = figma.createNodeFromSvg(`<svg width="${STAGE.width}" height="${STAGE.height}" viewBox="0 0 ${STAGE.width} ${STAGE.height}" fill="none" xmlns="http://www.w3.org/2000/svg">${polys}</svg>`)
  svg.name = 'Outlines'
  svg.fills = []
  svg.opacity = 0.9
  svg.findAll((n) => n.type === 'VECTOR').forEach((v, i) => {
    v.name = `Object ${i + 1}`
    v.strokes = [paint('outline')]
    v.strokeWeight = 1.5
    v.strokeAlign = 'CENTER'
  })
  return svg
}

// The workspace on A1ROI1. drafted: the seventh organoid's outline has been
// made from the two clicks and waits to be kept, with Thresholds and the GFP
// channel editor open.
function buildWorkspace(drafted) {
  const root = frame(drafted ? '1b · Workspace · drafted outline' : '1 · Workspace', { dir: 'V', w: SCREEN_W, h: SCREEN_H, fill: 'window', clip: true })
  const bar = add(root, use('TopBar'), { fillW: true })
  if (drafted) {
    const t = nested(bar, 'Thresholds')
    setProps(t, { Variant: 'Pressed' })
    tint(t, 'text')
  }
  const body = add(root, frame('Body', { dir: 'H', align: 'MIN' }), { fillW: true, fillH: true })
  add(body, use('ImageRail'), { fillH: true })

  // Without an image hash the stage stays black; the picture can be placed later.
  const stage = frame('Stage · A1ROI1', {
    dir: 'NONE',
    w: STAGE.width,
    h: STAGE.height,
    clip: true,
    fill: stageImage ? [paint('stage'), { type: 'IMAGE', imageHash: stageImage, scaleMode: 'FILL' }] : [paint('stage')],
  })
  add(body, stage, { fillW: true, fillH: true })

  place(stage, outlinesOverlay(), 0, 0)
  for (const l of STAGE.labels) {
    const tag = place(stage, use('ObjectLabel', { State: 'Default' }, { Number: l.text }), l.x, l.y)
    tag.name = `Object ${l.text}`
  }
  if (drafted) place(stage, shape('Draft outline', STAGE.width, STAGE.height, pointsPath(STAGE.draft, true), { stroke: 'draft', weight: 1.8, dash: [6, 4] }), 0, 0)
  STAGE.includeClicks.forEach((d, i) => {
    const c = place(stage, use('Click', { Kind: 'Include', Theme: 'Default' }), d.cx - 8, d.cy - 8)
    c.name = `Include click ${i + 1}`
  })

  const W = STAGE.width
  const H = STAGE.height
  let leftY = 12
  if (drafted) {
    const thresholds = place(stage, use('ThresholdPanel'), 12, leftY)
    leftY += thresholds.height + 12
  }
  place(stage, use('MeasurementsPanel'), 12, leftY)

  const hint = use('StageHint', {}, drafted ? { Before: 'Press', After: 'to keep the outline' } : {})
  if (drafted) setProps(nested(hint, 'Kbd'), { Key: 'C' })
  place(stage, hint, Math.round((W - hint.width) / 2), 12)

  const channels = use('ChannelList')
  place(stage, channels, W - 12 - channels.width, Math.round((H - channels.height) / 2))
  if (drafted) {
    const gfp = nested(channels, 'GFP')
    setProps(gfp, { State: 'Open' })
    setChannelRow(gfp, '3', 'channel-green')
    const editor = use('ChannelEditor')
    place(stage, editor, channels.x - 12 - editor.width, channels.y)
  }

  const d = use('Dock')
  place(stage, d, Math.round((W - d.width) / 2), H - 12 - d.height)
  if (drafted) {
    const outline = nested(d, 'Outline')
    setProps(outline, { State: 'Default' })
    setDockButton(outline, 'Default', 'S')
    const keep = nested(d, 'Keep')
    setProps(keep, { State: 'Next' })
    setDockButton(keep, 'Next', 'C')
  }
  return root
}

function buildStart() {
  const root = frame('2 · Start screen', { dir: 'V', w: SCREEN_W, h: SCREEN_H, fill: 'window', clip: true, align: 'CENTER' })
  add(root, iconButton('settings'), { abs: { x: SCREEN_W - 12 - 30, y: 12 } })
  const col = add(root, frame('Column', { dir: 'V', w: 688, pad: [72, 24, 0, 24] }))
  add(col, text('Organoid', 'display', 'text'))
  add(col, spacer('4', 4))
  add(col, text('Outline and measure objects in your microscopy images.', 'body', 'text-muted'))
  add(col, spacer('24', 24))
  add(col, frame('Actions', { dir: 'H', gap: 8 }, [
    button('New project from folder…', 'Primary', 'Large', 'folder-plus'),
    button('Open project…', 'Default', 'Large', 'folder-open'),
  ]))
  add(col, spacer('32', 32))
  add(col, text('Recent projects', 'heading', 'text'))
  add(col, spacer('8', 8))
  const list = add(col, frame('Recent projects', { dir: 'V', gap: 2 }), { fillW: true })
  const projects = [
    ['Kami organoids', '/Volumes/Lab/Kami/2026-10-02 Gen5', '5 / 12 done', 42, 'Hover'],
    ['Spheroids, drug screen', '~/Documents/Screens/plate-4', '96 / 96 done', 100],
    ['Kami organoids, September', '/Volumes/Lab/Kami/2026-09-11 Gen5', '48 / 48 done', 100],
    ['Liver organoids pilot', '~/Desktop/liver-pilot', '3 / 20 done', 15],
  ]
  for (const [name, path, done, share, state] of projects) {
    const row = add(list, use('ProjectRow', { State: state || 'Default' }, { Name: name, Path: path, Done: done }), { fillW: true })
    row.name = name
    setProgress(row, share)
  }
  return root
}

function buildFiles() {
  const { root, form } = wizard('3 · New project · 1 Files', 0, { status: '12 images · 3 patients', next: 'Next: Channels' })

  const choices = frame('Starting points', { dir: 'H', gap: 8, align: 'MIN' })
  const cards = [
    ['Selected', 'Kami organoids', 'BioTek Gen5 TIFFs named like A1ROI1_…_[Confocal DAPI 405,442]_001.tif. Scores match if-analysis.', '12 images, all complete'],
    ['Default', 'One file per channel', 'Files named like well3_DAPI.tif and well3_GFP.tif.', 'No images found'],
    ['Default', 'OME-TIFF multichannel', 'One .ome.tif per image; channel names come from the file.', 'No matching files'],
  ]
  for (const [state, name, description, fit] of cards) {
    const c = add(choices, use('Choice', { State: state }, { Name: name, Description: description, Fit: fit }), { fillW: true })
    c.name = name
  }
  add(form, section('Starting point', 'Ranked by how well each fits the 48 files in this folder. You can change everything below.', [choices]), { fillW: true })
  // Grid cards stretch to the tallest one.
  const tallest = Math.max(...choices.children.map((c) => c.height))
  for (const c of choices.children) {
    c.resize(c.width, tallest)
    c.layoutSizingHorizontal = 'FILL'
    c.layoutSizingVertical = 'FIXED'
  }

  const chips = frame('Chips', { dir: 'H', gap: 6, pad: [3, 0, 0, 0] })
  for (const [label, on] of [['sample', true], ['roi', true], ['treatment', false], ['patient', false]]) add(chips, chip(label, { selected: on }))
  const pattern = '^(?<sample>(?<treatment>[A-Za-z]+)(?<patient>\\d+))(?<roi>ROI\\d+)(?<channel>.+?)'
  add(form, section('How file names become images', null, [
    grid([
      [
        inputField('Match against', 'Select', 'File name', null, COL),
        field('File name pattern', [input('Mono', pattern), button('Copy AI prompt', 'Default', 'Medium', 'copy')], 'Named groups become fields; the channel group tells one image\'s files apart.', WIDE),
      ],
      [
        inputField('File types', 'Text', '.tif, .tiff', null, COL),
        inputField('Image name', 'Mono', '{sample}{roi}', 'A1 and ROI1 make A1ROI1.', COL),
        field('Fields that identify one image', chips, null, COL),
      ],
    ]),
  ]), { fillW: true })

  const notice = use('Notice', { Tone: 'Success' }, { Title: '48 files make 12 images, all complete', Text: 'Each image has BF, DAPI, GFP and TRITC. No files were skipped.' })
  notice.name = 'Notice'
  const inner = CONTENT_W - 2
  const pct = (p) => Math.round((inner * p) / 100)
  const rest = inner - pct(18) - 4 * pct(12)
  const images = table('Images', {
    width: CONTENT_W,
    cols: [{ w: pct(18) }, { w: pct(12) }, { w: pct(12) }, { w: pct(12) }, { w: pct(12) }, { w: rest }],
    head: ['Image', 'sample', 'treatment', 'patient', 'roi', 'Channels'],
    rows: [
      ['A1ROI1', 'A1', 'A', '1', 'ROI1', 'BF, DAPI, GFP, TRITC'],
      ['A1ROI2', 'A1', 'A', '1', 'ROI2', 'BF, DAPI, GFP, TRITC'],
      ['B1ROI1', 'B1', 'B', '1', 'ROI1', 'BF, DAPI, GFP, TRITC'],
      [{ text: 'and 9 more', colour: 'text-muted', span: 6 }],
    ],
  })
  const result = frame('Result', { dir: 'V', gap: 12 })
  add(result, notice, { fillW: true })
  add(result, images, { fillW: true })
  add(form, result, { fillW: true })
  return root
}

function buildChannels() {
  const { root, form } = wizard('4 · New project · 2 Channels', 1, { status: '4 channels · GFP and TRITC measured', back: true, next: 'Next: Measurement' })
  const inner = CONTENT_W - 2
  const cols = [{ w: 72 }, { w: 180 }, { w: 260 }, { w: 96 }, { w: 96 }, { w: inner - 752, num: true }, { w: 48 }]
  const channels = [
    ['BF', 'bright field', 'channel-brightfield', false, false],
    ['DAPI', 'dapi', 'channel-nuclei', true, false],
    ['GFP', 'gfp', 'channel-green', true, true],
    ['TRITC', 'tritc', 'channel-red', true, true],
  ]
  const tick = (on) => use('Checkbox', { Context: 'Chrome', State: on ? 'Checked' : 'Unchecked' })
  const rows = channels.map(([name, match, colour, required, measured]) => [
    { nodes: [swatch(colour)] },
    { nodes: [input('Text', name, 'Compact')], fill: true },
    { nodes: [input('Mono', match, 'Compact')], fill: true },
    { nodes: [tick(required)] },
    { nodes: [tick(measured)] },
    { text: '12 files', colour: 'text-muted' },
    { nodes: [iconButton('x', 'Quiet', 'Small')] },
  ])
  const list = table('Channels', { width: CONTENT_W, cols, head: ['Colour', 'Name', 'Text in the file name', 'Required', 'Measured', 'Found', ''], rows })
  const addRow = frame('Add', { dir: 'H' }, [button('Add channel', 'Default', 'Small', 'plus')])
  add(form, section('Channels', 'Each channel is found by a piece of text in the file name. The name you give it is what you see in the workspace and the export.', [list, addRow]), { fillW: true })

  add(form, section('Auto-outline', null, [
    grid([[inputField('Auto-outline looks at', 'Select', 'DAPI', 'The channel the outlining model sees. You can switch it in the dock while you work.', COL)]]),
  ]), { fillW: true })

  const found = [
    ['Bright Field', 'BF', 'channel-brightfield'],
    ['Confocal DAPI 405,442', 'DAPI', 'channel-nuclei'],
    ['Confocal GFP 469,525', 'GFP', 'channel-green'],
    ['Confocal TRITC 556,600', 'TRITC', 'channel-red'],
  ]
  const foundRows = found.map(([raw, name, colour]) => [
    { text: raw, mono: true },
    { nodes: [swatch(colour, 'dot'), text(name, 'body', 'text')] },
    { text: '12 files', colour: 'text-muted' },
    '',
  ])
  add(form, section('Channel text found in the files', null, [
    table('Channel text', { width: CONTENT_W, cols: [{ w: 252 }, { w: inner - 468 }, { w: 168, num: true }, { w: 48 }], head: ['Text in the file names', 'Becomes', 'Files', ''], rows: foundRows }),
  ]), { fillW: true })
  return root
}

function buildMeasurement() {
  const { root, form } = wizard('5 · New project · 3 Measurement (M3)', 2, { status: 'Score: thresholded mean, per patient', back: true, next: 'Next: Project' })
  const inner = CONTENT_W - 2
  const pct = (p) => Math.round((inner * p) / 100)
  const widths = [pct(15), pct(12), pct(12), pct(15), pct(15), pct(15)]
  const cols = widths.map((w, i) => ({ w, num: i >= 2 })).concat([{ w: inner - widths.reduce((a, b) => a + b, 0) }])
  const addHead = { nodes: [icon('plus', 14, 'accent-text'), text('Add', 'label', 'accent-text')] }
  const preview = table('Export preview', {
    width: CONTENT_W,
    cols,
    head: ['image', 'patient', 'object', 'area (px)', 'GFP score', 'TRITC score', addHead],
    rows: [
      ['A1ROI1', '1', '1', '11 008', '41.27', '3.12', ''],
      ['A1ROI1', '1', '2', '6 580', '18.64', '1.08', ''],
      ['A1ROI1', '1', '3', '19 461', '52.90', '6.45', ''],
    ],
  })
  add(form, section('What you\'ll get', 'One row per organoid in measurements.csv, shown with example values. Click a column to rename or remove it.', [preview]), { fillW: true })

  add(form, section('Two choices that change the numbers', null, [
    grid([[
      inputField('Brightness', 'Select', 'Like ImageJ (8-bit)', 'Each image is stretched like ImageJ\'s 8-bit conversion, so scores match your earlier analyses.', COL),
      inputField('One cutoff for', 'Select', 'Each patient', 'You set the cutoffs in the workspace while you outline.', COL),
    ]]),
  ]), { fillW: true })

  const more = frame('More options', { dir: 'H', gap: 8, pad: [12, 14], stroke: 'hairline', fill: 'surface', radius: 10 })
  add(more, icon('chevron-right', 14, 'text-muted'))
  const words = add(more, frame('Text', { dir: 'V' }), { fillW: true })
  add(words, text('More options', 'body-strong', 'text'), { fillW: true })
  add(words, text('Other measurements, raw values, background and summary sheets', 'small', 'text-muted'), { fillW: true })
  add(form, more, { fillW: true })
  return root
}

function buildProject() {
  const { root, form } = wizard('6 · New project · 4 Project', 3, { status: 'Opens A1ROI1 when created', back: true, next: 'Create project', nextIcon: 'check' })
  add(form, section('Project', null, [
    grid([[
      inputField('Name', 'Text', 'Kami organoids', null, COL),
      field('Save the project in', [input('Mono', '/Volumes/Lab/Kami/2026-10-02 Gen5/organoid-project'), button('Choose…')], 'The project folder holds the settings, thresholds, progress and one outline file per image. Your image files are never changed.', WIDE),
    ]]),
  ]), { fillW: true })

  const notice = use('Notice', { Tone: 'Success' }, { Title: 'Ready to create', Text: '12 images from 3 patients. Auto-outline looks at DAPI; GFP and TRITC get a score with brightness like ImageJ\'s 8-bit, and a cutoff for each patient.' })
  notice.name = 'Notice'
  const inner = CONTENT_W - 2
  const first = Math.round(inner * 0.18)
  const channelChips = frame('Channels', { dir: 'H', gap: 12 })
  for (const [name, colour] of [['BF', 'channel-brightfield'], ['DAPI', 'channel-nuclei'], ['GFP', 'channel-green'], ['TRITC', 'channel-red']]) {
    add(channelChips, frame(name, { dir: 'H', gap: 4 }, [swatch(colour, 'dot'), text(name, 'body', 'text')]))
  }
  const summary = table('Summary', {
    width: CONTENT_W,
    cols: [{ w: first }, { w: inner - first - 160 }, { w: 160, num: true }],
    rows: [
      [{ text: 'Images', colour: 'text-muted' }, '12, named like A1ROI1', { nodes: [button('Files', 'Quiet', 'Small')] }],
      [{ text: 'Channels', colour: 'text-muted' }, { nodes: [channelChips] }, { nodes: [button('Channels', 'Quiet', 'Small')] }],
      [{ text: 'Measurement', colour: 'text-muted' }, 'Area, GFP score and TRITC score; a cutoff per patient', { nodes: [button('Measurement', 'Quiet', 'Small')] }],
    ],
  })
  const ready = frame('Ready', { dir: 'V', gap: 12 })
  add(ready, notice, { fillW: true })
  add(ready, summary, { fillW: true })
  add(form, ready, { fillW: true })
  return root
}

// ---------------------------------------------------------------------------
// Placement and entry point
// ---------------------------------------------------------------------------

async function targetPage() {
  try {
    let node = await figma.getNodeByIdAsync(TARGET_NODE_ID)
    while (node && node.type !== 'PAGE') node = node.parent
    if (node) return node
  } catch (e) {
    // Another file: fall through to the current page.
  }
  return figma.currentPage
}

function findSection(page, name) {
  return page.children.find((n) => n.type === 'SECTION' && n.name === name) || null
}

function removePreviousRun(page) {
  for (const n of [...page.children]) if (n.type === 'SECTION' && (n.name === SECTION_NAME || n.name === DS_SECTION_NAME)) n.remove()
}

function rightOfContent(page) {
  let x = 0
  let y = null
  for (const n of page.children) {
    x = Math.max(x, n.x + n.width)
    y = y == null ? n.y : Math.min(y, n.y)
  }
  return { x: page.children.length ? x + 400 : 0, y: y || 0 }
}

function fitSection(section) {
  let w = 0
  let h = 0
  for (const n of section.children) {
    w = Math.max(w, n.x + n.width)
    h = Math.max(h, n.y + n.height)
  }
  section.resizeWithoutConstraints(w + GAP, h + GAP)
}

const SCREENS = [
  ['1 · Workspace', () => buildWorkspace(false)],
  ['1b · Workspace · drafted outline', () => buildWorkspace(true)],
  ['2 · Start screen', buildStart],
  ['3 · New project · 1 Files', buildFiles],
  ['4 · New project · 2 Channels', buildChannels],
  ['5 · New project · 3 Measurement (M3)', buildMeasurement],
  ['6 · New project · 4 Project', buildProject],
]

// Phase 1: fonts, variables, styles, and the design system section with the
// foundations and the component library. The screens section sits above it.
async function phaseSystem(page) {
  await resolveFonts()
  await buildVariables()
  await buildTextStyles()
  await buildEffectStyles()
  const origin = rightOfContent(page)
  const screens = figma.createSection()
  screens.name = SECTION_NAME
  screens.x = origin.x
  screens.y = origin.y
  screens.resizeWithoutConstraints(SCREENS.length * (SCREEN_W + GAP) + GAP, SCREEN_H + 2 * GAP)
  const ds = figma.createSection()
  ds.name = DS_SECTION_NAME
  ds.x = origin.x
  ds.y = origin.y + SCREEN_H + 2 * GAP + 400
  const foundations = buildFoundations(ds)
  foundations.x = GAP
  foundations.y = GAP
  await settle()
  const lib = await buildLibrary(ds)
  lib.x = GAP + foundations.width + 2 * GAP
  lib.y = GAP
  fitSection(ds)
  return { screens, ds }
}

// Reads back what phaseSystem made, for a phase that runs on its own.
async function openExisting(page) {
  const section = findSection(page, SECTION_NAME)
  const ds = findSection(page, DS_SECTION_NAME)
  if (!section || !ds) throw new Error(`No "${SECTION_NAME}" and "${DS_SECTION_NAME}" sections on this page: run the system phase first`)
  for (const col of await figma.variables.getLocalVariableCollectionsAsync()) {
    if (col.name !== 'Organoid colour' && col.name !== 'Organoid size') continue
    const modeId = col.modes[0].modeId
    if (col.name === 'Organoid colour') {
      colourCollection = col
      for (const [key, name] of [['dark', 'Dark'], ['light', 'Light'], ['safe', 'Colour-blind safe']]) {
        const m = col.modes.find((x) => x.name === name)
        MODES[key] = m ? m.modeId : null
      }
    }
    for (const [name, v] of await localVariables(col)) {
      const [group, token] = name.split('/')
      const value = v.valuesByMode[modeId]
      if (col.name === 'Organoid colour') {
        V[token] = v
        RGB[token] = { r: value.r, g: value.g, b: value.b }
      } else if (NUM[group]) {
        NUM[group].set(value, v)
      }
    }
  }
  for (const s of await figma.getLocalTextStylesAsync()) if (s.name.startsWith('Organoid/')) TS[s.name.slice(9)] = s
  for (const s of await figma.getLocalEffectStylesAsync()) if (s.name.startsWith('Organoid/shadow-')) FX[s.name.slice(16)] = s
  const fonts = new Map([['Inter|Regular', { family: 'Inter', style: 'Regular' }]])
  for (const s of Object.values(TS)) fonts.set(`${s.fontName.family}|${s.fontName.style}`, s.fontName)
  await Promise.all([...fonts.values()].map((f) => figma.loadFontAsync(f)))
  const lib = ds.children.find((n) => n.name === LIBRARY_NAME)
  if (!lib) throw new Error(`No "${LIBRARY_NAME}" frame in the design system section`)
  const byName = {}
  for (const n of lib.findAll((x) => x.type === 'COMPONENT_SET' || (x.type === 'COMPONENT' && x.parent.type !== 'COMPONENT_SET'))) {
    if (n.name.startsWith('icon/')) ICONS[n.name.slice(5)] = n
    else byName[n.name] = n
  }
  for (const [key, name] of Object.entries(COMPONENTS)) {
    if (!byName[name]) throw new Error(`Component "${name}" is missing from the library`)
    C[key] = byName[name]
  }
  return section
}

// Phase 2: the screens named, each replacing its earlier copy.
async function phaseScreens(section, names) {
  const built = []
  try {
    for (const name of names) {
      const index = SCREENS.findIndex(([n]) => n === name)
      if (index < 0) throw new Error(`Unknown screen ${name}`)
      for (const old of section.children.filter((n) => n.name === name)) old.remove()
      const screen = await SCREENS[index][1]()
      built.push(screen)
      section.appendChild(screen)
      screen.x = GAP + index * (SCREEN_W + GAP)
      screen.y = GAP
      await settle()
    }
  } catch (e) {
    for (const n of built) n.remove()
    throw e
  }
  fitSection(section)
  return built
}

async function main() {
  const page = await targetPage()
  await figma.setCurrentPageAsync(page)
  removePreviousRun(page)
  const before = new Set(page.children.map((n) => n.id))
  try {
    stageImage = figma.createImage(figma.base64Decode(stageJpegBase64())).hash
    figma.notify('Building the design system…', { timeout: 3000 })
    const { screens, ds } = await phaseSystem(page)
    for (const [name] of SCREENS) {
      figma.notify(`Building ${name}…`, { timeout: 1500 })
      await phaseScreens(screens, [name])
    }
    figma.viewport.scrollAndZoomIntoView([screens, ds])
    const fonts = `${FONTS.sans[400].family} / ${FONTS.mono[400].family}`
    figma.closePlugin(`Built the design system and ${SCREENS.length} screens (${fonts})${notes.length ? '. Note: ' + notes.join('; ') : ''}`)
  } catch (e) {
    // Leave the page as it was, so the next run starts clean.
    for (const n of [...page.children]) if (!before.has(n.id)) n.remove()
    throw e
  }
}

main().catch((e) => {
  console.error(e)
  figma.closePlugin(`Organoid mocks failed: ${e && e.message ? e.message : e}`)
})
