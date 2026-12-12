import { useApp } from '../data/appStore'
import { useMediaQuery } from './useMediaQuery'

/** True when the app shows dark grounds: Dark / BlackPink, or System while the OS is in dark appearance. */
export function useIsDarkScheme(): boolean {
  const theme = useApp((s) => s.prefs.theme)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  return theme === 'Dark' || theme === 'BlackPink' || (theme === 'System' && systemDark)
}
