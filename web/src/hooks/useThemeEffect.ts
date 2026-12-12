import { useEffect } from 'react'
import { useApp } from '../data/appStore'

const META_COLORS: Record<string, string> = {
  Light: '#F7F2E6',
  Pink: '#FFF5F7',
  Dark: '#211E1A',
  BlackPink: '#000000',
}

/** Applies the theme / font prefs to <html> (data attributes; all colors come from styles/themes.css). */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.prefs.theme)
  const font = useApp((s) => s.prefs.fontStyle)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = font

    // Browser UI / status bar color follows the theme; 'System' also follows the OS dark mode live.
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const applyMeta = () => {
      const meta = document.querySelector('meta[name="theme-color"]')
      meta?.setAttribute('content', META_COLORS[theme] ?? (query.matches ? '#211E1A' : '#F7F2E6'))
    }
    applyMeta()
    query.addEventListener('change', applyMeta)
    return () => query.removeEventListener('change', applyMeta)
  }, [theme, font])
}
