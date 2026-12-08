// Subscription plans on the web (docs/SUBSCRIPTION_PLAN.md). Everything here is behind VITE_PAYMENTS_ENABLED=1:
// when the flag is off nothing calls my_subscription() or /api/billing, and the 요금제 screens stay hidden.
// Real payment is not connected yet; the server answers 501 not_implemented for every billing action.
// Pure helpers are exported for tests; side effects take their dependencies as arguments.

import { useEffect, useState } from 'react'
import { BILLING_NOT_READY, parseMySubscription, type MySubscription, type PlanAction } from '../billing/plans'
import { getSupabase } from './supabase'

export const BILLING_ENDPOINT = '/api/billing'
const REQUEST_TIMEOUT_MS = 30_000

/** The 요금제 screens and billing calls exist only when VITE_PAYMENTS_ENABLED=1. */
export function paymentsEnabled(): boolean {
  return import.meta.env.VITE_PAYMENTS_ENABLED === '1'
}

// ---------------------------------------------------------------------------
// Errors

export const BILLING_NETWORK_ERROR = '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
const BILLING_GENERIC_ERROR = '지금은 결제를 진행할 수 없어요. 잠시 후 다시 시도해 주세요.'

const BILLING_ERROR_MESSAGES: Record<string, string> = {
  not_implemented: BILLING_NOT_READY,
  unauthorized: '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.',
  not_member: '가계부에 참여한 뒤에 할 수 있어요.',
  child_not_allowed: '자녀 계정에서는 할 수 없어요. 보호자에게 물어봐 주세요.',
  age_check_required: '만 14세 이상인지 먼저 확인해 주세요.',
  already_subscribed: '이미 플러스를 이용하고 있어요.',
  rate_limited: '잠시 뒤에 다시 시도해 주세요.',
  billing_unavailable: BILLING_GENERIC_ERROR,
  payments_disabled: '지원하지 않는 기능이에요.',
}

export class BillingError extends Error {
  /** HTTP status, or null for network / timeout errors. */
  readonly status: number | null
  readonly code: string | null
  constructor(message: string, status: number | null = null, code: string | null = null) {
    super(message)
    this.name = 'BillingError'
    this.status = status
    this.code = code
  }
}

/** Code / HTTP status → Korean message. 501 always reads "결제는 아직 준비 중이에요.". */
export function billingErrorMessage(code: string | null | undefined, status: number | null | undefined): string {
  if (status === 501) return BILLING_NOT_READY
  if (code && BILLING_ERROR_MESSAGES[code]) return BILLING_ERROR_MESSAGES[code]
  if (status == null) return BILLING_NETWORK_ERROR
  if (status === 401) return BILLING_ERROR_MESSAGES.unauthorized
  if (status === 409) return BILLING_ERROR_MESSAGES.already_subscribed
  if (status === 429) return BILLING_ERROR_MESSAGES.rate_limited
  return BILLING_GENERIC_ERROR
}

// ---------------------------------------------------------------------------
// my_subscription()

export type RpcCall = (fn: string, args?: Record<string, unknown>) => Promise<unknown>

async function supabaseRpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

/** my_subscription() → MySubscription. Throws on RPC failure or a malformed answer. */
export async function fetchMySubscription(rpc: RpcCall = supabaseRpc): Promise<MySubscription> {
  const sub = parseMySubscription(await rpc('my_subscription'))
  if (!sub) throw new Error('malformed my_subscription answer')
  return sub
}

export interface SubscriptionState {
  subscription: MySubscription | null
  failed: boolean
  reload: () => void
}

/**
 * Loads my_subscription() while `active` (flag on, signed in, not demo). Inactive → never calls the RPC
 * and returns { subscription: null }.
 */
export function useMySubscription(active: boolean, rpc: RpcCall = supabaseRpc): SubscriptionState {
  const [state, setState] = useState<{ subscription: MySubscription | null; failed: boolean }>({ subscription: null, failed: false })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!active) return
    let cancelled = false
    fetchMySubscription(rpc)
      .then((subscription) => {
        if (!cancelled) setState({ subscription, failed: false })
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ subscription: s.subscription, failed: true }))
      })
    return () => {
      cancelled = true
    }
  }, [active, rpc, version])

  return { ...state, reload: () => setVersion((v) => v + 1) }
}

// ---------------------------------------------------------------------------
// POST /api/billing

/** POST /api/billing. Resolves with the JSON body on 2xx; throws BillingError (Korean message) otherwise. */
export async function requestBilling(
  token: string,
  body: PlanAction | { action: 'confirm'; provider: string; receipt: string },
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetchImpl(BILLING_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    throw new BillingError(BILLING_NETWORK_ERROR)
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // static host 404 / HTML error page
  }
  const fields = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
  if (!res.ok) {
    const code = typeof fields.code === 'string' ? fields.code : null
    throw new BillingError(billingErrorMessage(code, res.status), res.status, code)
  }
  return fields
}
