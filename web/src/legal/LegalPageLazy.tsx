import { lazy, Suspense } from 'react'
import type { LegalRoute } from './route'

// The legal page (with its text and CSS) loads only on /privacy and /terms, so it stays out of the main bundle.
const LegalPage = lazy(() => import('./LegalPage'))

export function LegalPageLazy({ route }: { route: LegalRoute }) {
  return (
    <Suspense fallback={null}>
      <LegalPage route={route} />
    </Suspense>
  )
}
