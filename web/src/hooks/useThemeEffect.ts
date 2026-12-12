import { useEffect } from 'react'
import { useApp } from '../data/appStore'
import { fontLoader } from '../data/fontLoader'
import { syncThemeColor } from '../data/statusBar'
import { useIsDarkScheme } from './useColorScheme'

/**
 * Applies the theme / font prefs to <html> (data attributes; all colors come from styles/themes.css, the numeral
 * font from data-num) and loads the font files of a downloadable font style (data/fontLoader.ts).
 * The browser UI color (theme-color) is the status-bar color: the header panel on the main screen (MainScreen
 * sets it), the theme's ground elsewhere (data/statusBar.ts).
 */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.prefs.theme)
  const font = useApp((s) => s.prefs.fontStyle)
  const numberFont = useApp((s) => s.prefs.numberFont)
  const dark = useIsDarkScheme()

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = font
    root.dataset.num = numberFont
  }, [theme, font, numberFont])

  // Downloadable styles (Pretendard, 주아, …): start loading as soon as the saved style is known; the CSS
  // fallback stack shows until the font is ready. A failure leaves the fallback (the 글자 스타일 row shows it).
  // Built-in styles fetch nothing.
  useEffect(() => {
    fontLoader.load(font).catch(() => {})
  }, [font])

  // After the theme attribute above (same commit): the ground color may have changed.
  useEffect(() => {
    syncThemeColor()
  }, [theme, dark])
}
