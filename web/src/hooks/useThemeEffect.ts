import { useEffect } from 'react'
import { useApp } from '../data/appStore'
import { fontLoader } from '../data/fontLoader'
import { syncThemeColor } from '../data/statusBar'
import { useIsDarkScheme } from './useColorScheme'

/**
 * Applies the theme / 글꼴 prefs to <html> (data attributes; colors and font stacks come from styles/themes.css)
 * and loads the files of a handmade or downloadable 글꼴 (data/fontLoader.ts).
 * The browser UI color (theme-color) is the status-bar color: the header panel on the main screen (MainScreen
 * sets it), the theme's ground elsewhere (data/statusBar.ts).
 */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.prefs.theme)
  const font = useApp((s) => s.prefs.fontStyle)
  const dark = useIsDarkScheme()

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = font
  }, [theme, font])

  // 주아, handmade (동글, …; both preloaded by index.html) and downloadable styles (Pretendard, …): load as soon as the
  // saved style is known; the CSS fallback stack shows until the font is ready. A failure leaves the fallback (the
  // 글꼴 row shows it). System styles fetch nothing.
  useEffect(() => {
    fontLoader.load(font).catch(() => {})
  }, [font])

  // After the theme attribute above (same commit): the ground color may have changed.
  useEffect(() => {
    syncThemeColor()
  }, [theme, dark])
}
