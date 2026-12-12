import { useEffect } from 'react'
import { useApp } from '../data/appStore'
import { headerPalette } from '../data/headerColors'
import { useIsDarkScheme } from './useColorScheme'

/**
 * Applies the theme / font prefs to <html> (data attributes; all colors come from styles/themes.css).
 * The browser UI / status bar color is the month summary panel color (header color pref, light or dark
 * variant), since the panel starts at the very top of the main screen.
 */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.prefs.theme)
  const font = useApp((s) => s.prefs.fontStyle)
  const headerColor = useApp((s) => s.prefs.headerColor)
  const dark = useIsDarkScheme()

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = font
  }, [theme, font])

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', headerPalette(headerColor, dark).bg)
  }, [headerColor, dark])
}
