import { useEffect, useRef, useState } from 'react'
import { ColourField } from '../lib/ColourField'
import { rgbToHex } from '../lib/color'
import { ACCENT_PALETTE, AUTO_OUTLINE, DEFAULT_ACCENT, OUTLINE_PALETTE, shownAccent, stageAccent } from './accentColours'
import type { OutlineStyle, ThemeChoice } from './preferences'
import { usePreferences } from './usePreferences'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
]

const OUTLINE_STYLES: { value: OutlineStyle; label: string; title: string }[] = [
  { value: 'line', label: 'Line', title: 'Only the edge of each object is drawn' },
  { value: 'filled', label: 'Filled', title: 'The inside of each object is tinted too, so small or faint ones are easier to find' },
]

/** "Automatic" in the outline colour's menu: it has no one colour, so its swatch shows four of the palette's. */
const AUTO_SWATCH = `conic-gradient(${[0, 3, 6, 7]
  .map((index, quarter) => `${rgbToHex(stageAccent(OUTLINE_PALETTE[index].hex).outline)} ${quarter * 25}% ${(quarter + 1) * 25}%`)
  .join(', ')})`

/**
 * The app's own Settings (⌘,), not a project's: the theme, the accent, how
 * outlines are drawn on the image (colour and style), hints on the image and
 * colour-blind friendly colours. Changes apply as they are made, so there is no Cancel;
 * Esc or Done closes it.
 */
export function AppSettingsDialog(props: { onClose: () => void }) {
  const preferences = usePreferences()
  const dialog = useRef<HTMLDialogElement>(null)
  const [accentMenu, setAccentMenu] = useState(false)
  const [outlineMenu, setOutlineMenu] = useState(false)
  const accent = preferences.accent ?? DEFAULT_ACCENT
  const autoOutline = preferences.outline === AUTO_OUTLINE
  // The theme on show, which applyPreferences has already put on <html>.
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="app-settings"
      aria-labelledby="app-settings-title"
      onCancel={(event) => {
        event.preventDefault()
        props.onClose()
      }}
    >
      <header>
        <h2 id="app-settings-title">Settings</h2>
      </header>
      <div className="app-settings-body">
        <div className="settings-row">
          <div>
            <div className="field-label">Theme</div>
            <div className="field-hint">The image area stays dark in every theme.</div>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {THEMES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={preferences.theme === value}
                title={value === 'system' ? 'Follow macOS: light or dark as the system is' : undefined}
                onClick={() => preferences.update({ theme: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <div>
            <div className="field-label">Accent colour</div>
            <div className="field-hint">
              Marks the selected image, the current step and the main button. Each theme makes it as light or dark as it needs to
              stay readable.
            </div>
          </div>
          <ColourField
            label="accent"
            title="Accent colour"
            palette={ACCENT_PALETTE}
            swatch={(hex) => shownAccent(hex, theme)}
            color={accent}
            onChange={(hex) => preferences.update({ accent: hex.toLowerCase() === DEFAULT_ACCENT ? null : hex.toLowerCase() })}
            open={accentMenu}
            onOpenChange={setAccentMenu}
          />
        </div>
        <div className="settings-row">
          <div>
            <div className="field-label">Outline colour</div>
            <div className="field-hint">
              Kept outlines on the image, the Auto-outline box and the selected object's number. Automatic picks, for each
              image, the colour that stands out most from the channels you are showing.
            </div>
          </div>
          <ColourField
            label="outlines"
            title="Outline colour"
            palette={OUTLINE_PALETTE}
            swatch={(hex) => rgbToHex(stageAccent(hex).outline)}
            color={autoOutline ? accent : (preferences.outline ?? accent)}
            onChange={(hex) => preferences.update({ outline: hex.toLowerCase() })}
            follow={[
              {
                name: 'Same as accent',
                color: accent,
                active: preferences.outline === null,
                onSelect: () => preferences.update({ outline: null }),
              },
              {
                name: 'Automatic',
                color: accent,
                swatch: AUTO_SWATCH,
                active: autoOutline,
                onSelect: () => preferences.update({ outline: AUTO_OUTLINE }),
              },
            ]}
            open={outlineMenu}
            onOpenChange={setOutlineMenu}
          />
        </div>
        <div className="settings-row">
          <div>
            <div className="field-label">Outline style</div>
            <div className="field-hint">
              Filled also tints the inside of each object, which makes small or faint outlines easier to find. The outline
              you are making is always a dashed line.
            </div>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Outline style">
            {OUTLINE_STYLES.map(({ value, label, title }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={preferences.outlineStyle === value}
                title={title}
                onClick={() => preferences.update({ outlineStyle: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <div>
            <div className="field-label">Hints on the image</div>
            <div className="field-hint">While you outline, a line at the top of the image says what to do next.</div>
          </div>
          <button
            type="button"
            className="switch"
            role="switch"
            aria-checked={preferences.hints}
            aria-label="Hints on the image"
            onClick={() => preferences.update({ hints: !preferences.hints })}
          />
        </div>
        {/* <div className="settings-row"> */}
        {/*   <div> */}
        {/*     <div className="field-label">Colour-blind friendly colours</div> */}
        {/*     <div className="field-hint"> */}
        {/*       Clicks on the image use white and orange with + and − marks instead of green and red. */}
        {/*     </div> */}
        {/*     <ClickSample /> */}
        {/*   </div> */}
        {/*   <button */}
        {/*     type="button" */}
        {/*     className="switch" */}
        {/*     role="switch" */}
        {/*     aria-checked={preferences.colourBlind} */}
        {/*     aria-label="Colour-blind friendly colours" */}
        {/*     onClick={() => preferences.update({ colourBlind: !preferences.colourBlind })} */}
        {/*   /> */}
        {/* </div> */}
      </div>
      <footer>
        <span className="muted">Changes apply right away.</span>
        <span className="spacer" />
        <button type="button" className="primary" autoFocus onClick={props.onClose}>
          Done
        </button>
      </footer>
    </dialog>
  )
}

/** The include and exclude clicks as they look with the setting off and on, on the dark stage. */
function ClickSample() {
  return (
    <div className="click-compare" aria-hidden="true">
      <span className="click-sample off">
        <Click kind="include" />
        <Click kind="exclude" />
        Off
      </span>
      <span className="click-sample on">
        <Click kind="include" mark />
        <Click kind="exclude" mark />
        On
      </span>
    </div>
  )
}

function Click(props: { kind: 'include' | 'exclude'; mark?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className={props.kind}>
      <circle cx="8" cy="8" r="6" />
      {props.mark && <path d={props.kind === 'include' ? 'M5 8H11M8 5V11' : 'M5 8H11'} />}
    </svg>
  )
}
