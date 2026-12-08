import { lazy, Suspense } from 'react'

// The guardian confirm page loads only on /guardian-confirm, so it stays out of the main bundle.
const GuardianConfirmPage = lazy(() => import('./GuardianConfirmPage'))

export function GuardianConfirmLazy() {
  return (
    <Suspense fallback={null}>
      <GuardianConfirmPage />
    </Suspense>
  )
}
