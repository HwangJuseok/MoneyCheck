import { useApp } from '../data/appStore'
import { isDarkTheme } from '../data/statusBar'
import { useMediaQuery } from './useMediaQuery'

/** True when the app shows dark grounds: Dark / BlackPink, or System while the OS is in dark appearance. */
export function useIsDarkScheme(): boolean {
  const theme = useApp((s) => s.prefs.theme)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  return isDarkTheme(theme, systemDark)
}
