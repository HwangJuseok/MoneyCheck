import { lazy, Suspense } from 'react'
import { loadChunk } from '../sheets/loadChunk'

// The guardian confirm page loads only on /guardian-confirm, so it stays out of the main bundle.
const GuardianConfirmPage = lazy(() => loadChunk(() => import('./GuardianConfirmPage')))

export function GuardianConfirmLazy() {
  return (
    <Suspense fallback={null}>
      <GuardianConfirmPage />
    </Suspense>
  )
}
