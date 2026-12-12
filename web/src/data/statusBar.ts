// Status-bar area color (iPhone Safari / home-screen app) and the browser UI color.
//
// The main screen's header panel starts at the very top (design comp D), so the area under the status bar has to
// be exactly the panel color; every other screen shows the ground (--bg) there.
//
// - <html> background (index.css) is var(--status-bar-bg, var(--bg)). MainScreen sets --status-bar-bg to the
//   panel color while it is shown. Safari 26 no longer tints its bars from <meta name="theme-color">: it samples
//   the page (root background, fixed elements at the top edge) and blurs that color in under the status bar.
//   The body used to give the root its ground color (#F1F2F4 under a white panel), which showed as a slightly
//   darker blurred band over the panel.
// - <meta name="theme-color"> follows the same color for browsers that still read it.
// - <meta name="apple-mobile-web-app-status-bar-style> is picked by index.html at launch from the saved prefs
//   (statusBarStyleFor below; the inline script there must give the same answer, see statusBar.test.ts).

import type { AppTheme } from '../domain'
import { headerPalette, parseHeaderColor } from './headerColors'

export type StatusBarStyle = 'default' | 'black-translucent'

/** Dark grounds: Dark / BlackPink, or System while the OS is dark (hooks/useColorScheme.ts). */
export function isDarkTheme(theme: AppTheme, systemDark: boolean): boolean {
  return theme === 'Dark' || theme === 'BlackPink' || (theme === 'System' && systemDark)
}

/**
 * Home-screen app status bar: 'black-translucent' draws white status-bar text over the page (the panel reaches
 * the top), which disappears on the light panels (기본 #FFFFFF, 하늘 #DCEAFE in light mode). Those get 'default'
 * (dark text; iOS keeps the status bar out of the page). Every dark panel keeps 'black-translucent'.
 */
export function statusBarStyleFor(headerColor: string | null | undefined, dark: boolean): StatusBarStyle {
  const panel = headerPalette(parseHeaderColor(headerColor ?? null), dark)
  return isLightColor(panel.bg) ? 'default' : 'black-translucent'
}

/** #RRGGBB → true when dark text reads better on it than white (relative luminance above 0.4). */
function isLightColor(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4
}

/**
 * Sets (color) or clears (null) the status-bar color override and updates theme-color to match. Without an
 * override the ground color (--bg of the current theme) is used.
 */
export function setStatusBarColor(color: string | null): void {
  const root = document.documentElement
  if (color) root.style.setProperty('--status-bar-bg', color)
  else root.style.removeProperty('--status-bar-bg')
  syncThemeColor()
}

/** theme-color = the status-bar color: the override if set, else the theme's ground. Call after a theme change. */
export function syncThemeColor(): void {
  const root = document.documentElement
  const color =
    root.style.getPropertyValue('--status-bar-bg').trim() || getComputedStyle(root).getPropertyValue('--bg').trim()
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}
