import { useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** ≥1024px: two-column desktop layout. */
export const DESKTOP_QUERY = '(min-width: 1024px)'
/** <768px: phone layout (bottom sheets). */
export const PHONE_QUERY = '(max-width: 767.98px)'
