// Checkout return URL: `/?billing=success|fail` (POST /api/billing checkout successUrl / failUrl).
// Kept apart from ./plans so the main screen (hooks/useBillingReturnParam.ts) does not load the plan texts.

export const BILLING_RETURN_SUCCESS = '결제를 확인하고 있어요.'
export const BILLING_RETURN_FAIL = '결제를 완료하지 못했어요.'

export const BILLING_RETURN_PARAM = 'billing'
export type BillingReturn = 'success' | 'fail'

/** `?billing=success|fail` → the result; anything else (missing, other values) → null. */
export function parseBillingReturn(search: string): BillingReturn | null {
  const value = new URLSearchParams(search).get(BILLING_RETURN_PARAM)
  return value === 'success' || value === 'fail' ? value : null
}

/** Whether the URL has a `billing` parameter at all (also unknown values, which are stripped too). */
export function hasBillingParam(search: string): boolean {
  return new URLSearchParams(search).has(BILLING_RETURN_PARAM)
}

/** Same URL without `billing` (other query params and the hash are kept). */
export function stripBillingParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(BILLING_RETURN_PARAM)
  return url.toString()
}

/** Toast after coming back from the checkout. */
export function billingReturnToast(result: BillingReturn): { message: string; kind: 'info' | 'error' } {
  return result === 'success' ? { message: BILLING_RETURN_SUCCESS, kind: 'info' } : { message: BILLING_RETURN_FAIL, kind: 'error' }
}
