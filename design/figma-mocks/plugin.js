// Organoid settled screens: builds the app's six settled screens in Figma as
// editable layers, from the "Organoid workspace" design canvas.
//
// It writes the Organoid design tokens as variables, text and effect styles, a
// small component library, then the screens, all in one section on the page
// that holds node TARGET_NODE_ID (else the current page). Running it again
// replaces its own section and updates the variables and styles in place.
//
// The work is split in phases (phaseSystem, phaseScreens) that can also run
// one at a time, each in its own script: later phases find the variables,
// styles and components by name (openExisting).
//
// build.mjs prepends TOKENS (tokens.json) and STAGE (stage-outlines.json) and
// appends stageJpegBase64(); edit this file, then run `node build.mjs`.

const TARGET_NODE_ID = '76:2364'
const SECTION_NAME = 'Organoid · settled screens'
const LIBRARY_NAME = 'Organoid components'
const SCREEN_W = 1440
const SCREEN_H = 900
const GAP = 80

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

// Tabler icon paths exactly as the canvas draws them (24 px grid).
const ICON_PATHS = {
  'chevron-left': ['M15 6l-6 6l6 6'],
  'chevron-right': ['M9 6l6 6l-6 6'],
  'chevron-down': ['M6 9l6 6l6 -6'],
  'chevron-up': ['M6 15l6 -6l6 6'],
  'chevrons-right': ['M7 7l5 5l-5 5', 'M13 7l5 5l-5 5'],
  check: ['M5 12l5 5l10 -10'],
  'circle-check': ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M9 12l2 2l4 -4'],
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
  chart: ['M3 3v18h18', 'M20 18v3', 'M16 16v5', 'M12 13v8', 'M8 16v5', 'M3 11c6 0 5 -5 9 -5s3 5 9 5'],
  table: ['M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14z', 'M3 10h18', 'M10 3v18'],
  pointer: ['M14.185 13.14l5.644 -2.202c1.625 -.634 1.538 -2.962 -.13 -3.473l-14.319 -4.382c-1.41 -.431 -2.73 .888 -2.298 2.298l4.382 14.318c.51 1.668 2.84 1.755 3.473 .13l2.202 -5.644a1.84 1.84 0 0 1 1.045 -1.045'],
  'auto-outline': ['M3 12l3 0', 'M12 3l0 3', 'M7.8 7.8l-2.2 -2.2', 'M16.2 7.8l2.2 -2.2', 'M7.8 16.2l-2.2 2.2', 'M12 12l9 3l-4 2l-2 4l-3 -9'],
  freehand: ['M4 15c2 -4.97 7.356 -11 9 -11c4.25 0 -5.5 11.958 -3 13s5.65 -6.678 7.4 -5.902c1.75 .777 -1.05 7.589 -.3 8.63s3.15 -.897 3.9 -2.728'],
  wand: [
    'M6 21l15 -15l-3 -3l-15 15l3 3',
    'M15 6l3 3',
    'M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2',
    'M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2',
  ],
  undo: ['M9 14l-4 -4l4 -4', 'M5 10h11a4 4 0 1 1 0 8h-1'],
  redo: ['M15 14l4 -4l-4 -4', 'M19 10h-11a4 4 0 1 0 0 8h1'],
}

// Variable groups in Figma; the CSS name stays the code syntax.
function colorGroup(name) {
  if (name.startsWith('channel-')) return 'channel'
  if (/^(stage|float-|outline|draft|handle|prompt-)/.test(name)) return 'stage'
  return 'chrome'
}

// ---------------------------------------------------------------------------
// State shared by the builders
// ---------------------------------------------------------------------------

const V = {} // colour token -> Variable
const NUM = { space: new Map(), radius: new Map() } // px value -> Variable
const RGB = {} // colour token -> dark value, the paint's fallback colour
const TS = {} // text style name -> TextStyle
const FX = {} // effect style name -> EffectStyle
const ICONS = {} // icon name -> ComponentNode
const C = {} // component name -> ComponentNode | ComponentSetNode
const FONTS = {} // 'sans' | 'mono' -> { 400, 500, 600 } FontName
const notes = []
let pending = [] // style assignments (async under dynamic-page)
let stageImage = null // image hash of the stage picture, when there is one

// Component key -> its name in Figma, which is how later phases find it.
const COMPONENTS = {
  Kbd: 'Kbd',
  Button: 'Button',
  IconButton: 'Icon button',
  Chip: 'Chip',
  Input: 'Input',
  Checkbox: 'Checkbox',
  Radio: 'Radio',
  Choice: 'Choice',
  Step: 'Step',
  Notice: 'Notice',
  Progress: 'Progress',
  RailItem: 'Rail item',
  RailGroup: 'Rail group',
  ProjectRow: 'Project row',
  ChannelRow: 'Channel row',
  DockButton: 'Dock button',
}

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
  const batch = pending
  pending = []
  await Promise.all(batch)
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
  const modes = {
    dark: ensureMode(colours, 'Dark', 0),
    light: ensureMode(colours, 'Light', 1),
    safe: ensureMode(colours, 'Colour-blind safe', 2),
  }
  const existing = await localVariables(colours)
  for (const token of TOKENS.color.tokens) {
    const name = `${colorGroup(token.name)}/${token.name}`
    const v = existing.get(name) || figma.variables.createVariable(name, colours, 'COLOR')
    const values = themed(token.value)
    for (const [mode, modeId] of Object.entries(modes)) {
      if (modeId) v.setValueForMode(modeId, hexToRgba(values[mode]))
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
  }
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
// opacity, effect ('float' | 'menu' | 'dialog'), clip, w, h (fixed sizes).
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

function spacer(name = 'Spacer', h = 1, w = 1) {
  const f = figma.createFrame()
  f.name = name
  f.fills = []
  f.resize(w, h)
  return f
}

const grow = () => fillW(spacer('Spacer'))

function text(str, styleName, colour, o = {}) {
  const st = TS[styleName]
  if (!st) throw new Error(`Unknown text style ${styleName}`)
  const t = figma.createText()
  t.name = o.name || str.slice(0, 48)
  // Set from the style too, so sizes are right before the async style lands.
  t.fontName = st.fontName
  t.fontSize = st.fontSize
  t.lineHeight = st.lineHeight
  t.letterSpacing = st.letterSpacing
  t.textCase = st.textCase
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
  const i = ICONS[name].createInstance()
  i.name = name
  if (size !== 18) i.resize(size, size)
  tint(i, colour)
  return i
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
// Components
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
  node.componentPropertyReferences = { characters: key }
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

function shelf(title, nodes, description) {
  const group = frame(title, { dir: 'V', gap: 12 })
  add(group, text(title, 'heading', 'text'))
  const row = frame('Items', { dir: 'H', gap: 24, align: 'MIN' })
  add(group, row)
  for (const n of nodes) add(row, n)
  add(library, group)
  if (description) for (const n of nodes) if (n.type === 'COMPONENT' || n.type === 'COMPONENT_SET') n.description = description
  return group
}

function combine(name, variants, description) {
  const set = figma.combineAsVariants(variants, figma.currentPage)
  set.name = name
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
  if (description) set.description = description
  shelf(name, [set])
  return set
}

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
      v.strokeWeight = 1.2 // 1.6 on the 24 grid, drawn at 18 px
      v.constraints = { horizontal: 'SCALE', vertical: 'SCALE' }
    }
    ICONS[name] = comp
    nodes.push(comp)
  }
  shelf('Icons', nodes, 'Tabler icon, 1.6 stroke on its 24 px grid. Tint the vector strokes.')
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
  C.Kbd = combine('Kbd', variants, 'A keyboard key. Chrome on window surfaces, Float on the stage, Accent inside the dock\'s next step.')
}

function buildButtons() {
  const variants = []
  const looks = {
    Default: { fill: 'surface', stroke: 'border-control', ink: 'text' },
    Primary: { fill: 'accent', ink: 'on-accent', strong: true },
    Quiet: { ink: 'text-muted' },
    Pressed: { fill: 'surface-raised', stroke: 'border-control', ink: 'text' },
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
  C.Button = combine('Button', variants, 'Default, Primary (one per screen), Quiet (toolbar and Cancel), Pressed (a panel toggle that is open). Icons are 14 px.')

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
  C.IconButton = combine('Icon button', iconVariants, 'Icon-only button; give it an accessible name in code.')
}

function buildChip() {
  const variants = []
  for (const [state, l] of Object.entries({ Default: ['border-control', null, 'text'], Selected: ['accent', 'selected', 'accent-text'] })) {
    const c = component(`State=${state}`, { dir: 'H', gap: 6, pad: [0, 10], h: 24, stroke: l[0], fill: l[1], radius: 999 })
    const t = add(c, text('sample', 'label', l[2], { name: 'Label' }))
    textProp(c, 'Label', t)
    variants.push(c)
  }
  C.Chip = combine('Chip', variants, 'A toggle; Selected means on.')
}

function buildInput() {
  const kinds = [
    ['Text', 'Default', 30, 'body', 'Kami organoids'],
    ['Text', 'Compact', 26, 'body', 'DAPI'],
    ['Mono', 'Default', 30, 'numeric', '{sample}{roi}'],
    ['Mono', 'Compact', 26, 'numeric', 'dapi'],
    ['Select', 'Default', 30, 'body', 'File name'],
    ['Search', 'Default', 30, 'body', 'Filter images'],
  ]
  const variants = []
  for (const [kind, size, h, typeName, sample] of kinds) {
    const c = component(`Kind=${kind}, Size=${size}`, { dir: 'H', gap: 6, pad: [0, 8], w: 240, h, fill: 'surface-sunken', stroke: 'border-control', radius: 5 })
    if (kind === 'Search') add(c, icon('search', 14, 'text-muted'))
    const t = add(c, text(sample, typeName, kind === 'Search' ? 'text-muted' : 'text', { name: 'Value', truncate: true }), { fillW: true })
    textProp(c, 'Value', t)
    if (kind === 'Select') add(c, icon('chevron-down', 14, 'text-muted'))
    variants.push(c)
  }
  C.Input = combine('Input', variants, 'Text field, select and search. Fill the width of its column.')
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

function buildCheckbox() {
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
  C.Checkbox = combine('Checkbox', variants, 'Chrome in forms and tables; Float shows or hides a channel on the stage.')

  const radios = []
  for (const state of ['Selected', 'Unselected']) {
    const on = state === 'Selected'
    const c = component(`State=${state}`, { dir: 'H', justify: 'CENTER', w: 14, h: 14, fill: on ? 'accent' : 'surface-sunken', stroke: on ? null : 'border-control', radius: 999 })
    if (on) add(c, rect('Dot', 6, 6, 'on-accent', { radius: 999 }))
    radios.push(c)
  }
  C.Radio = combine('Radio', radios)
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
    variants.push(c)
  }
  C.Choice = combine('Choice', variants, 'A radio card: name, plain description, and how well it fits the folder.')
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
  C.Step = combine('Step', variants, 'A wizard step tab. Done shows a check instead of the number.')
}

function buildNotice() {
  const c = component('Notice', { dir: 'H', gap: 10, pad: [10, 12], w: 920, align: 'MIN', stroke: 'success', fill: 'surface', radius: 10 })
  add(c, icon('circle-check', 18, 'success'))
  const body = add(c, frame('Body', { dir: 'V' }), { fillW: true })
  const title = add(body, text('Ready to create', 'body-strong', 'text', { name: 'Title' }), { fillW: true })
  const msg = add(body, text('12 images from 3 patients.', 'body', 'text-muted', { name: 'Text' }), { fillW: true })
  textProp(c, 'Title', title)
  textProp(c, 'Text', msg)
  C.Notice = c
  shelf('Notice', [c], 'Success notice. Warning and error use the same layout with warning and danger.')
}

function buildProgress() {
  const variants = []
  for (let v = 0; v <= 100; v += 5) {
    const c = component(`Value=${v}`, { dir: 'NONE', w: 120, h: 4, fill: 'hairline', radius: 999, clip: true })
    const bar = rect('Bar', Math.max(0.01, 1.2 * v), 4, 'success', { radius: 999 })
    c.appendChild(bar)
    bar.x = 0
    bar.y = 0
    bar.constraints = { horizontal: 'SCALE', vertical: 'STRETCH' }
    if (v === 0) bar.visible = false
    variants.push(c)
  }
  C.Progress = combine('Progress', variants, 'Done share in 5% steps; stretch it to any width.')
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
  C.RailItem = combine('Rail item', variants, 'An image in the rail. The dot is filled when the image is done; the count is its objects.')

  const g = component('Rail group', { dir: 'H', justify: 'SPACE_BETWEEN', pad: [12, 8, 4, 8], w: 224 })
  const label = add(g, text('Patient 1', 'overline', 'text-muted', { name: 'Label' }))
  const count = add(g, text('3/4', 'overline', 'text-muted', { name: 'Count' }))
  textProp(g, 'Label', label)
  textProp(g, 'Count', count)
  C.RailGroup = g
  shelf('Rail group', [g], 'Group heading in the image rail: the grouping value and done/total.')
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
  C.ProjectRow = combine('Project row', variants, 'A recent project on the start screen; the remove button shows on hover.')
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
  for (const state of ['Shown', 'Hidden']) {
    const shown = state === 'Shown'
    const c = component(`State=${state}`, { dir: 'H', gap: 8, pad: [0, 8], h: 32, radius: 5 })
    add(c, use('Checkbox', { Context: 'Float', State: shown ? 'Checked' : 'Unchecked' }))
    const name = add(c, text('GFP', 'body-medium', shown ? 'float-text' : 'float-muted', { name: 'Name', width: nameWidth }))
    const key = add(c, use('Kbd', { Context: 'Float', Size: 'Default' }, { Key: '3' }))
    key.isExposedInstance = true
    const sw = add(c, swatch('channel-green'))
    if (!shown) sw.opacity = 0.35
    textProp(c, 'Name', name)
    variants.push(c)
  }
  C.ChannelRow = combine('Channel row', variants, 'C1 channel list row: show/hide, name, key, colour. Override the swatch fill per channel.')
}

function buildDockButton() {
  const looks = {
    Default: { ink: 'float-muted', label: 'label', kbd: 'Float' },
    Selected: { ink: 'float-accent', fill: 'float-accent-soft', label: 'label', kbd: 'Float' },
    Next: { ink: 'float-on-accent', fill: 'float-accent', label: 'small-strong', kbd: 'Accent' },
    Disabled: { ink: 'float-muted', label: 'label', kbd: 'Float', opacity: 0.4 },
  }
  const variants = []
  for (const [state, l] of Object.entries(looks)) {
    const c = component(`State=${state}`, { dir: 'H', gap: 7, pad: [0, 10], h: 34, radius: 5, fill: l.fill, opacity: l.opacity })
    const ic = add(c, icon('pointer', 18, l.ink))
    ic.name = 'Icon'
    const label = add(c, text('Select', l.label, l.ink, { name: 'Label' }))
    const key = add(c, use('Kbd', { Context: l.kbd, Size: 'Dock' }, { Key: 'V' }))
    key.isExposedInstance = true
    const menu = add(c, icon('chevron-up', 14, l.ink))
    menu.name = 'Menu'
    swapProp(c, 'Icon', ic, ICONS.pointer.id)
    textProp(c, 'Label', label)
    boolProp(c, 'Menu', menu, false)
    variants.push(c)
  }
  C.DockButton = combine('Dock button', variants, 'A tool in the dock. Next is the suggested next step; Menu adds the chevron of a tool with options.')
}

async function buildLibrary(parent) {
  library = frame(LIBRARY_NAME, { dir: 'V', gap: 40, pad: 48, fill: 'window', radius: 10 })
  add(parent, library)
  buildIcons()
  buildKbd()
  buildButtons()
  buildChip()
  buildInput()
  buildCheckbox()
  buildChoice()
  buildSteps()
  buildNotice()
  buildProgress()
  buildRail()
  buildProjectRow()
  buildChannelRow()
  buildDockButton()
  await settle()
  return library
}

// ---------------------------------------------------------------------------
// Pieces shared by screens
// ---------------------------------------------------------------------------

function button(label, variant = 'Default', size = 'Medium', iconName) {
  const i = use('Button', { Variant: variant, Size: size }, { Label: label })
  if (iconName) {
    setProps(i, { 'Show icon': true, Icon: ICONS[iconName].id })
    tint(i, { Default: 'text', Primary: 'on-accent', Quiet: 'text-muted', Pressed: 'text' }[variant])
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

function input(kind, value, size = 'Default') {
  const i = use('Input', { Kind: kind, Size: size }, { Value: value })
  i.name = value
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

// A labelled form field. control: a node, or several in a row. hint: text.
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
// width; cells are strings, { text, style, colour, mono, span } or
// { nodes, fill } (fill: the first node takes the cell's width). Cells are
// never bare nodes: reading a property a node lacks throws in Figma.
function table(name, { width, cols, head, rows, foot, float = false, rowH = 36, lastRowRule = false }) {
  const edge = float ? 'float-hairline' : 'hairline'
  const t = frame(name, { dir: 'V', w: width, pad: 1, stroke: edge, radius: 10, fill: float ? null : 'surface', clip: true })
  const padX = float ? 6 : 10
  const bodyStyle = float ? 'small' : 'body'
  const ink = float ? 'float-text' : 'text'
  const muted = float ? 'float-muted' : 'text-muted'

  const row = (cells, kind, ruleBelow) => {
    const r = frame(kind === 'head' ? 'Header' : 'Row', {
      dir: 'H',
      h: rowH,
      fill: kind === 'head' ? (float ? 'float-surface' : 'surface-raised') : null,
      stroke: ruleBelow || kind === 'foot' ? edge : null,
      sides: kind === 'foot' ? { top: 1 } : ruleBelow ? { bottom: 1 } : null,
      align: 'CENTER',
    })
    add(t, r, { fillW: true })
    let col = 0
    for (const cell of cells) {
      const span = cell && cell.span ? cell.span : 1
      const spec = cols[col]
      const w = cols.slice(col, col + span).reduce((s, c) => s + c.w, 0)
      const c = frame('Cell', { dir: 'H', gap: 6, pad: [0, padX], w, h: rowH, justify: spec.num ? 'MAX' : 'MIN' })
      add(r, c)
      if (cell == null || cell === '') {
        // empty cell
      } else if (typeof cell === 'string' || cell.text != null) {
        const s = typeof cell === 'string' ? { text: cell } : cell
        const styleName = kind === 'head' ? 'label' : s.mono ? 'numeric' : s.style || bodyStyle
        const colour = s.colour || (kind === 'head' || kind === 'foot' ? muted : ink)
        add(c, text(s.text, styleName, colour, { align: spec.num ? 'RIGHT' : 'LEFT', truncate: true }), { fillW: true })
      } else {
        cell.nodes.forEach((n, i) => add(c, n, { fillW: !!cell.fill && i === 0 }))
      }
      col += span
    }
    return r
  }

  if (head) row(head, 'head', true)
  rows.forEach((cells, i) => row(cells, 'body', lastRowRule || i < rows.length - 1 || !!foot))
  if (foot) row(foot, 'foot', false)
  return t
}

// Section of a wizard step: a heading, an optional lede, then the content.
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
    add(s, node, Object.assign({ fillW: node.type !== 'INSTANCE' || node.name === 'Notice' }, o))
  }
  return s
}

const CONTENT_W = 920 // the wizard column, 968 less 24 px each side
const COL = (CONTENT_W - 24) / 3 // one of three grid columns, 12 px apart
const WIDE = COL * 2 + 12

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

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

function topBar() {
  const bar = frame('Top bar', { dir: 'H', gap: 12, pad: [0, 12], h: 44, fill: 'surface', stroke: 'hairline', sides: { bottom: 1 } })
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
  add(bar, frame('Panels', { dir: 'H', gap: 4 }, [button('Thresholds', 'Quiet', 'Medium', 'chart'), button('Measurements', 'Pressed', 'Medium', 'table')]))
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

function measurementsPanel() {
  const panel = frame('Measurements panel', Object.assign({ dir: 'V', gap: 12, pad: 12, w: 280 }, FLOAT))
  const title = add(panel, frame('Title', { dir: 'H', justify: 'SPACE_BETWEEN' }), { fillW: true })
  add(title, frame('Name', { dir: 'H', gap: 4, align: 'BASELINE' }, [text('Measurements', 'body-strong', 'float-text'), text('· A1ROI1', 'body', 'float-muted')]))
  const tools = add(title, frame('Tools', { dir: 'H', gap: 2 }))
  add(tools, frame('Copy', { dir: 'H', pad: [0, 6], h: 24, radius: 5 }, [text('Copy', 'label', 'float-muted')]))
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

function hintPill() {
  return frame('Hint', Object.assign({ dir: 'H', gap: 8, pad: [6, 12] }, FLOAT, { radius: 999 }), [
    text('Press', 'small', 'float-text'),
    use('Kbd', { Context: 'Float', Size: 'Default' }, { Key: 'S' }),
    text('to outline the organoid', 'small', 'float-text'),
  ])
}

function channelList() {
  const list = frame('Channels (C1)', Object.assign({ dir: 'V', gap: 2, pad: 6 }, FLOAT))
  const channels = [
    ['BF', '1', 'channel-brightfield', false],
    ['DAPI', '2', 'channel-nuclei', true],
    ['GFP', '3', 'channel-green', true],
    ['TRITC', '4', 'channel-red', false],
  ]
  for (const [name, key, colour, shown] of channels) {
    const row = add(list, use('ChannelRow', { State: shown ? 'Shown' : 'Hidden' }, { Name: name }))
    row.name = name
    setProps(nested(row, 'Kbd'), { Key: key })
    row.findOne((n) => n.name === 'Swatch').fills = [paint(colour)]
  }
  return list
}

function dockButton(state, label, iconName, key, menu) {
  const b = use('DockButton', { State: state }, { Label: label, Icon: ICONS[iconName].id, Menu: !!menu })
  b.name = label
  setProps(nested(b, 'Kbd'), { Key: key })
  tint(b, { Default: 'float-muted', Selected: 'float-accent', Next: 'float-on-accent', Disabled: 'float-muted' }[state])
  return b
}

function dockSeparator() {
  return frame('Separator', { dir: 'H', pad: [0, 4] }, [rect('Line', 1, 20, 'float-hairline')])
}

function dock() {
  const d = frame('Dock', Object.assign({ dir: 'H', gap: 2, pad: 4 }, FLOAT))
  add(d, dockButton('Default', 'Select', 'pointer', 'V'))
  const auto = add(d, frame('Auto-outline', { dir: 'H', radius: 5, fill: 'float-accent-soft' }))
  const tool = add(auto, dockButton('Selected', 'Auto-outline', 'auto-outline', 'A'))
  tool.fills = []
  add(auto, rect('Divider', 1, 18, 'float-accent', { opacity: 0.3 }))
  add(auto, frame('Model channel', { dir: 'H', gap: 6, pad: [0, 8], h: 34, radius: 5 }, [
    swatch('channel-nuclei'),
    text('DAPI', 'label', 'float-accent'),
    icon('chevron-up', 14, 'float-accent'),
  ]))
  add(d, dockButton('Default', 'Freehand', 'freehand', 'F', true))
  add(d, dockSeparator())
  add(d, dockButton('Next', 'Outline', 'wand', 'S'))
  add(d, dockButton('Disabled', 'Keep', 'check', 'C'))
  add(d, dockSeparator())
  const done = add(d, dockButton('Default', 'Done', 'chevrons-right', 'N'))
  return { d, done }
}

function undoRedo(width) {
  const pill = frame('Undo and redo', Object.assign({ dir: 'H', w: width, h: 34 }, FLOAT))
  const undo = add(pill, frame('Undo', { dir: 'H', justify: 'CENTER', h: 32, radius: 5 }, [icon('undo', 18, 'float-muted')]), { fillW: true })
  undo.name = 'Undo'
  add(pill, rect('Divider', 1, 18, 'float-hairline'))
  const redo = add(pill, frame('Redo', { dir: 'H', justify: 'CENTER', h: 32, radius: 5, opacity: 0.4 }, [icon('redo', 18, 'float-muted')]), { fillW: true })
  redo.name = 'Redo (disabled)'
  return pill
}

async function buildWorkspace() {
  const root = frame('1 · Workspace', { dir: 'V', w: SCREEN_W, h: SCREEN_H, fill: 'window', clip: true })
  add(root, topBar(), { fillW: true })
  const body = add(root, frame('Body', { dir: 'H', align: 'MIN' }), { fillW: true, fillH: true })
  add(body, imageRail(), { fillH: true })

  // Without an image hash the stage stays black; the picture can be placed later.
  const stage = frame('Stage · A1ROI1', {
    dir: 'NONE',
    w: STAGE.width,
    h: STAGE.height,
    clip: true,
    fill: stageImage ? [paint('stage'), { type: 'IMAGE', imageHash: stageImage, scaleMode: 'FILL' }] : [paint('stage')],
  })
  add(body, stage, { fillW: true, fillH: true })

  const overlay = outlinesOverlay()
  stage.appendChild(overlay)
  overlay.x = 0
  overlay.y = 0
  for (const l of STAGE.labels) {
    const tag = frame(`Object ${l.text}`, { dir: 'H', justify: 'CENTER', w: 18, h: 16, radius: 8, fill: [paint('stage', 0.75)], stroke: 'outline' }, [text(l.text, 'tag', 'float-text')])
    tag.strokeAlign = 'CENTER'
    stage.appendChild(tag)
    tag.x = l.x
    tag.y = l.y
  }
  STAGE.includeClicks.forEach((d, i) => {
    const dot = figma.createEllipse()
    dot.name = `Include click ${i + 1}`
    dot.resize(12, 12)
    dot.fills = [paint('prompt-include')]
    dot.strokes = [paint('prompt-ring')]
    dot.strokeWeight = 2
    dot.strokeAlign = 'CENTER'
    stage.appendChild(dot)
    dot.x = d.cx - 6
    dot.y = d.cy - 6
  })

  const W = STAGE.width
  const H = STAGE.height
  const panel = measurementsPanel()
  stage.appendChild(panel)
  panel.x = 12
  panel.y = 12

  const hint = hintPill()
  stage.appendChild(hint)
  hint.x = Math.round((W - hint.width) / 2)
  hint.y = 12

  const channels = channelList()
  stage.appendChild(channels)
  channels.x = W - 12 - channels.width
  channels.y = Math.round((H - channels.height) / 2)

  const { d, done } = dock()
  stage.appendChild(d)
  d.x = Math.round((W - d.width) / 2)
  d.y = H - 12 - d.height

  const pill = undoRedo(done.width)
  stage.appendChild(pill)
  pill.x = d.x + done.x
  pill.y = d.y + done.y - 14 - pill.height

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
  for (const [label, on] of [['sample', true], ['roi', true], ['treatment', false], ['patient', false]]) {
    add(chips, use('Chip', { State: on ? 'Selected' : 'Default' }, { Label: label }))
  }
  const pattern = '^(?<sample>(?<treatment>[A-Za-z]+)(?<patient>\\d+))(?<roi>ROI\\d+)(?<channel>.+?)'
  add(form, section('How file names become images', null, [
    grid([
      [
        field('Match against', input('Select', 'File name'), null, COL),
        field('File name pattern', [input('Mono', pattern), button('Copy AI prompt', 'Default', 'Medium', 'copy')], 'Named groups become fields; the channel group tells one image\'s files apart.', WIDE),
      ],
      [
        field('File types', input('Text', '.tif, .tiff'), null, COL),
        field('Image name', input('Mono', '{sample}{roi}'), 'A1 and ROI1 make A1ROI1.', COL),
        field('Fields that identify one image', chips, null, COL),
      ],
    ]),
  ]), { fillW: true })

  const notice = use('Notice', {}, { Title: '48 files make 12 images, all complete', Text: 'Each image has BF, DAPI, GFP and TRITC. No files were skipped.' })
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
    grid([[field('Auto-outline looks at', input('Select', 'DAPI'), 'The channel the outlining model sees. You can switch it in the dock while you work.', COL)]]),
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
      field('Brightness', input('Select', 'Like ImageJ (8-bit)'), 'Each image is stretched like ImageJ\'s 8-bit conversion, so scores match your earlier analyses.', COL),
      field('One cutoff for', input('Select', 'Each patient'), 'You set the cutoffs in the workspace while you outline.', COL),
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
      field('Name', input('Text', 'Kami organoids'), null, COL),
      field('Save the project in', [input('Mono', '/Volumes/Lab/Kami/2026-10-02 Gen5/organoid-project'), button('Choose…')], 'The project folder holds the settings, thresholds, progress and one outline file per image. Your image files are never changed.', WIDE),
    ]]),
  ]), { fillW: true })

  const notice = use('Notice', {}, { Title: 'Ready to create', Text: '12 images from 3 patients. Auto-outline looks at DAPI; GFP and TRITC get a score with brightness like ImageJ\'s 8-bit, and a cutoff for each patient.' })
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

function findSection(page) {
  return page.children.find((n) => n.type === 'SECTION' && n.name === SECTION_NAME) || null
}

function removePreviousRun(page) {
  for (const n of [...page.children]) if (n.type === 'SECTION' && n.name === SECTION_NAME) n.remove()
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
  ['1 · Workspace', buildWorkspace],
  ['2 · Start screen', buildStart],
  ['3 · New project · 1 Files', buildFiles],
  ['4 · New project · 2 Channels', buildChannels],
  ['5 · New project · 3 Measurement (M3)', buildMeasurement],
  ['6 · New project · 4 Project', buildProject],
]

// Phase 1: fonts, variables, styles, the section and the component library.
async function phaseSystem(page) {
  await resolveFonts()
  await buildVariables()
  await buildTextStyles()
  await buildEffectStyles()
  const origin = rightOfContent(page)
  const section = figma.createSection()
  section.name = SECTION_NAME
  section.x = origin.x
  section.y = origin.y
  const lib = await buildLibrary(section)
  lib.x = GAP
  lib.y = GAP + SCREEN_H + 2 * GAP
  fitSection(section)
  return section
}

// Reads back what phaseSystem made, for a phase that runs on its own.
async function openExisting(page) {
  const section = findSection(page)
  if (!section) throw new Error(`No "${SECTION_NAME}" section on this page: run the system phase first`)
  for (const col of await figma.variables.getLocalVariableCollectionsAsync()) {
    if (col.name !== 'Organoid colour' && col.name !== 'Organoid size') continue
    const modeId = col.modes[0].modeId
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
  const lib = section.children.find((n) => n.name === LIBRARY_NAME)
  if (!lib) throw new Error(`No "${LIBRARY_NAME}" frame in the section`)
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
    const section = await phaseSystem(page)
    for (const [name] of SCREENS) {
      figma.notify(`Building ${name}…`, { timeout: 1500 })
      await phaseScreens(section, [name])
    }
    figma.viewport.scrollAndZoomIntoView([section])
    const fonts = `${FONTS.sans[400].family} / ${FONTS.mono[400].family}`
    figma.closePlugin(`Built 6 screens and the component library (${fonts})${notes.length ? '. Note: ' + notes.join('; ') : ''}`)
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
