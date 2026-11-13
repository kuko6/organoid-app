import { useMemo } from 'react'
import type { Rgb } from '../lib/color'
import { stageOutline } from '../preferences/accentColours'
import { usePreferences } from '../preferences/usePreferences'

/** How kept outlines are drawn on the image. RGB, for deck.gl. */
export type OutlineLook = {
  colour: Rgb
  /** Text on a fill of `colour` (the selected object's number). */
  onColour: Rgb
  /** The inside is tinted too, not just the edge drawn. */
  filled: boolean
  /** Kept outlines and their numbers are left out, to see the image under them. */
  hidden: boolean
}

/**
 * The person's outline colour and style (Settings, ⌘,) for the open image.
 * `shown` are the colours of the channels on show, which the automatic
 * colour is picked against; `hidden` is the workspace's show/hide toggle.
 */
export function useOutlineLook(shown: readonly Rgb[], hidden: boolean): OutlineLook {
  const { accent, outline, outlineStyle } = usePreferences()
  // By content: the channel list is rebuilt whenever any display setting changes.
  const shownKey = JSON.stringify(shown)
  return useMemo(() => {
    const colours = stageOutline({ accent, outline }, JSON.parse(shownKey) as Rgb[])
    return { colour: colours.outline, onColour: colours.onOutline, filled: outlineStyle === 'filled', hidden }
  }, [accent, outline, outlineStyle, shownKey, hidden])
}
