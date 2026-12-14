import { useEffect } from 'react'
import { billingReturnToast, hasBillingParam, parseBillingReturn, stripBillingParam } from '../billing/returnParam'
import { actions, appMode, appStore } from '../data/appStore'
import { paymentsEnabled } from '../data/paymentsFlag'

/**
 * Back from the checkout (`/?billing=success|fail`, the successUrl / failUrl of POST /api/billing checkout):
 * once the main screen is up (signed in, VITE_PAYMENTS_ENABLED=1), open 설정 → 요금제 안내 (mounting the page
 * loads my_subscription() again), show a toast and remove the parameter.
 * With the flag off (or in demo mode, or for an unknown value) the parameter is only removed.
 */
export function useBillingReturnParam(ready: boolean): void {
  useEffect(() => {
    if (typeof window === 'undefined' || !hasBillingParam(window.location.search)) return
    const strip = () => window.history.replaceState(window.history.state, '', stripBillingParam(window.location.href))
    // Flag off: nothing to show, so do not wait for the main screen.
    if (!paymentsEnabled()) {
      strip()
      return
    }
    if (!ready) return
    const result = parseBillingReturn(window.location.search)
    strip()
    if (!result || appMode !== 'supabase' || !appStore.getState().session) return
    actions().openSheet({ kind: 'settings', page: 'plan' })
    const toast = billingReturnToast(result)
    actions().showToast(toast.message, toast.kind)
  }, [ready])
}
