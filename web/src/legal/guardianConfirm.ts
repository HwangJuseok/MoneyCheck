// /guardian-confirm: the guardian opens the link from the consent e-mail and presses "동의 확인", which
// POSTs the token to /api/child-consent-confirm (no login, docs/CHILD_CONSENT_PLAN.md §2 / N8).
// No app imports here (the page renders without booting auth / sync).

import {
  GUARDIAN_CONFIRM_ALREADY,
  GUARDIAN_CONFIRM_EXPIRED,
  GUARDIAN_CONFIRM_FAILED,
  GUARDIAN_CONFIRM_INVALID,
  GUARDIAN_CONFIRM_RATE_LIMITED,
  GUARDIAN_CONFIRM_SUCCESS,
} from './guardianConsentText'

export const CHILD_CONSENT_CONFIRM_ENDPOINT = '/api/child-consent-confirm'
/** Below the function's 30 s maxDuration (vercel.json), so a slow answer still reaches the page. */
const REQUEST_TIMEOUT_MS = 25_000

export type GuardianConfirmOutcome = 'confirmed' | 'alreadyConfirmed' | 'invalid' | 'expired' | 'rateLimited' | 'failed'

/** Both success outcomes (the consent is confirmed). */
export function isGuardianConfirmSuccess(outcome: GuardianConfirmOutcome | null): boolean {
  return outcome === 'confirmed' || outcome === 'alreadyConfirmed'
}

/** Token from the page URL (`?token=…`); empty / missing → null. */
export function tokenFromSearch(search: string): string | null {
  const token = new URLSearchParams(search).get('token')?.trim()
  return token ? token : null
}

/** Same URL without the token (kept out of the history / address bar once read). */
export function stripTokenParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete('token')
  return url.toString()
}

export function guardianConfirmMessage(outcome: GuardianConfirmOutcome): string {
  switch (outcome) {
    case 'confirmed':
      return GUARDIAN_CONFIRM_SUCCESS
    case 'alreadyConfirmed':
      return GUARDIAN_CONFIRM_ALREADY
    case 'invalid':
      return GUARDIAN_CONFIRM_INVALID
    case 'expired':
      return GUARDIAN_CONFIRM_EXPIRED
    case 'rateLimited':
      return GUARDIAN_CONFIRM_RATE_LIMITED
    default:
      return GUARDIAN_CONFIRM_FAILED
  }
}

/** HTTP status + body → outcome (200 ok [already] / 400 invalid_token / 410 expired_token / 429 / anything else). */
export function guardianConfirmOutcome(status: number | null, body: unknown): GuardianConfirmOutcome {
  const fields = (body && typeof body === 'object' ? body : {}) as { ok?: unknown; code?: unknown; already?: unknown }
  if (status === 200 && fields.ok === true) return fields.already === true ? 'alreadyConfirmed' : 'confirmed'
  if (fields.code === 'expired_token' || status === 410) return 'expired'
  if (fields.code === 'invalid_token' || status === 400) return 'invalid'
  if (status === 429) return 'rateLimited'
  return 'failed'
}

/** POST /api/child-consent-confirm {token}. Never throws. */
export async function confirmGuardianConsent(token: string, fetchImpl: typeof fetch = fetch): Promise<GuardianConfirmOutcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetchImpl(CHILD_CONSENT_CONFIRM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    })
  } catch {
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // HTML error page
  }
  return guardianConfirmOutcome(res.status, payload)
}
