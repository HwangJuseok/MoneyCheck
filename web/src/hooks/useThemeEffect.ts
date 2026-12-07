import { useEffect } from 'react'
import { transactionTypeColor } from '../domain'
import { useApp } from '../data/appStore'

const META_COLORS: Record<string, string> = {
  Light: '#F7F2E6',
  Pink: '#FFF5F7',
  Dark: '#2B2E33',
  BlackPink: '#000000',
}

/** Applies the theme / font prefs to <html> (data attributes + domain transaction colors). */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.prefs.theme)
  const font = useApp((s) => s.prefs.fontStyle)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = font
    root.style.setProperty('--income', transactionTypeColor('수입', theme))
    root.style.setProperty('--expense', transactionTypeColor('지출', theme))
    root.style.setProperty('--fixed', transactionTypeColor('고정 지출', theme))

    // Browser UI / status bar color follows the theme; 'System' also follows the OS dark mode live.
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const applyMeta = () => {
      const meta = document.querySelector('meta[name="theme-color"]')
      meta?.setAttribute('content', META_COLORS[theme] ?? (query.matches ? '#2B2E33' : '#F7F2E6'))
    }
    applyMeta()
    query.addEventListener('change', applyMeta)
    return () => query.removeEventListener('change', applyMeta)
  }, [theme, font])
}
