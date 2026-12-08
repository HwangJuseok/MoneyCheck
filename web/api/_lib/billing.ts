// Subscription billing endpoints (docs/SUBSCRIPTION_PLAN.md §1-4). Handlers for
//   POST /api/billing                       Bearer  {action:'checkout', period} | {action:'confirm', provider, receipt} | {action:'cancel'}
//   POST /api/billing-webhook?provider=…    no auth, the provider verifies the signature
// With PAYMENTS_ENABLED off both answer 404 payments_disabled before the token or the body is read.
// Every provider event goes through the same steps: mc_payment_event_record → skip duplicates →
// mc_subscription_apply → mc_payment_event_finish (0006). Only events already finished as applied / ignored
// are duplicates; one left received / failed is processed again when the provider retries.
// Logs carry only short codes: never tokens, receipts, signatures, keys or database messages.

import { bearerToken, json, RETRY_LATER, type RateLimiter } from './ocrCore.js'
import type { ProviderLookup } from './payments/registry.js'
import { isPublicProviderId } from './payments/registry.js'
import { BILLING_PERIODS, PaymentError, type BillingPeriod, type PaymentEvent, type ProviderId } from './payments/types.js'
import { SOURCE_OF_PROVIDER, SubscriptionStoreError, type SubscriptionSource, type SubscriptionStore } from './subscriptionStore.js'

export const BILLING_RATE_LIMIT = { requests: 20, windowMs: 10 * 60 * 1000 }
/** StoreKit 2 JWS transactions are a few KB; anything far bigger did not come from our apps. */
export const MAX_RECEIPT_CHARS = 64 * 1024
export const MAX_WEBHOOK_BODY_CHARS = 256 * 1024

export const BILLING_MESSAGES = {
  disabled: '지원하지 않는 기능이에요.',
  method: 'POST만 지원해요.',
  unauthorized: '로그인이 필요해요.',
  expired: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  badRequest: '요청 형식이 올바르지 않아요.',
  invalidReceipt: '결제 정보를 확인하지 못했어요.',
  notSubscribed: '구독 중인 요금제가 없어요.',
  notCancelableHere: '이 요금제는 여기서 해지할 수 없어요.',
  notMember: '가계부를 만들거나 참여한 뒤에 구독할 수 있어요.',
  childNotAllowed: '만 14세 미만은 구독할 수 없어요.',
  ageCheckRequired: '만 14세 이상인지 먼저 확인해 주세요.',
  alreadySubscribed: '이미 플러스를 이용 중이에요.',
  rateLimited: `요청이 너무 많아요. ${RETRY_LATER}`,
  notImplemented: '결제는 아직 준비 중이에요.',
  unavailable: `결제 기능을 잠시 쓸 수 없어요. ${RETRY_LATER}`,
  invalidSignature: '서명을 확인하지 못했어요.',
} as const

/** mc_subscription_apply exceptions (0006) that a retry cannot fix: the event is finished as failed. */
const PERMANENT_APPLY_ERRORS: readonly string[] = ['household_not_found', 'invalid_status', 'invalid_source', 'invalid_billing_period', 'invalid_period']
/** Which provider cancels a subscription of each source. manual (granted with SQL) is not cancelled here. */
const PROVIDER_OF_SOURCE: Readonly<Record<SubscriptionSource, ProviderId | null>> = { web_toss: 'toss', ios_appstore: 'appstore', manual: null }

// ---------------------------------------------------------------------------
// Dependencies
// ---------------------------------------------------------------------------

interface CommonDeps {
  /** PAYMENTS_ENABLED (./billingConfig.ts). false → 404 payments_disabled for every request. */
  paymentsEnabled: boolean
  /** Service-role store (0006); null (or a throw) when SUPABASE_SECRET_KEY / URL are missing → 503. */
  getStore(): SubscriptionStore | null
  /** Real providers only in deployments (./payments/registry.ts); tests inject the mock. null → 501. */
  getProvider: ProviderLookup
}

export interface BillingDeps extends CommonDeps {
  /** The user id for a Supabase access token, or null when it is invalid. A throw → 503. */
  verifyUser(token: string): Promise<string | null>
  rateLimiter: RateLimiter
  /** Web app base URL without a trailing slash (APP_BASE_URL), for the checkout return URLs. */
  appBaseUrl: string
}

export type WebhookDeps = CommonDeps

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const errorBody = (status: number, message: string, code: string) => json(status, { error: message, code })

export const paymentsDisabled = (): Response => errorBody(404, BILLING_MESSAGES.disabled, 'payments_disabled')
const unavailable = () => errorBody(503, BILLING_MESSAGES.unavailable, 'billing_unavailable')
const badRequest = (message: string = BILLING_MESSAGES.badRequest) => errorBody(400, message, 'bad_request')
const notImplemented = () => errorBody(501, BILLING_MESSAGES.notImplemented, 'not_implemented')

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: BILLING_MESSAGES.method, code: 'method_not_allowed' }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'POST' },
  })
}

function storeOf(deps: CommonDeps): SubscriptionStore | null {
  try {
    return deps.getStore()
  } catch {
    return null
  }
}

/** Short code for logs. */
function codeOf(error: unknown): string {
  if (error instanceof PaymentError) return `payment:${error.code}`
  if (error instanceof SubscriptionStoreError) return error.raised ?? error.message
  return error instanceof Error ? error.name : typeof error
}

/** Response for a provider failure; null when the error is not a PaymentError. */
function paymentErrorResponse(error: unknown, invalidInput: () => Response): Response | null {
  if (!(error instanceof PaymentError)) return null
  switch (error.code) {
    case 'not_implemented':
      return notImplemented()
    case 'invalid_signature':
    case 'invalid_receipt':
      return invalidInput()
    case 'provider_error':
      return unavailable()
  }
}

export type ProcessOutcome =
  | { duplicate: true; applied: false; subscription: null; failedCode: null }
  | { duplicate: false; applied: boolean; subscription: Record<string, unknown> | null; failedCode: string | null }

async function finishQuietly(store: SubscriptionStore, id: string | number, status: 'applied' | 'ignored' | 'failed', errorCode: string | null, tag: string) {
  try {
    await store.finishEvent(id, status, errorCode)
  } catch (error) {
    // event_not_found / invalid_status (0006) or a transient error: the row stays 'received'.
    console.warn(`[${tag}] mc_payment_event_finish failed`, codeOf(error))
  }
}

/**
 * record → (duplicate: stop) → apply (when the event carries a change) → finish.
 * A permanent apply error (PERMANENT_APPLY_ERRORS) is finished as failed and returned in failedCode.
 * Any other store error is thrown (→ 503, so a webhook is redelivered). 0006 reports an existing
 * (provider, event_id) row as a duplicate only when it is applied / ignored; a received / failed row is
 * reset to received and processed again (apply is an upsert of the same values).
 */
export async function processEvent(store: SubscriptionStore, event: PaymentEvent, tag = 'billing'): Promise<ProcessOutcome> {
  const { id, duplicate } = await store.recordEvent(event)
  if (duplicate) return { duplicate: true, applied: false, subscription: null, failedCode: null }
  if (!event.change) {
    await finishQuietly(store, id, 'ignored', null, tag)
    return { duplicate: false, applied: false, subscription: null, failedCode: null }
  }
  let subscription: Record<string, unknown>
  try {
    subscription = await store.apply(event.change, SOURCE_OF_PROVIDER[event.provider])
  } catch (error) {
    const raised = error instanceof SubscriptionStoreError ? error.raised : null
    if (raised && PERMANENT_APPLY_ERRORS.includes(raised)) {
      console.warn(`[${tag}] event not applied`, raised)
      await finishQuietly(store, id, 'failed', raised, tag)
      return { duplicate: false, applied: false, subscription: null, failedCode: raised }
    }
    await finishQuietly(store, id, 'failed', 'apply_failed', tag)
    throw error
  }
  await finishQuietly(store, id, 'applied', null, tag)
  return { duplicate: false, applied: true, subscription, failedCode: null }
}

/** An event from confirm / cancel must be for the caller's own household. */
const isForHousehold = (event: PaymentEvent, householdId: string) =>
  (event.householdId === null || event.householdId === householdId) && (!event.change || event.change.householdId === householdId)

type Action =
  | { action: 'checkout'; period: BillingPeriod }
  | { action: 'confirm'; provider: 'toss' | 'appstore'; receipt: string }
  | { action: 'cancel' }

export function parseBillingAction(body: unknown): Action | null {
  if (!isRecord(body)) return null
  switch (body.action) {
    case 'checkout':
      return typeof body.period === 'string' && (BILLING_PERIODS as readonly string[]).includes(body.period)
        ? { action: 'checkout', period: body.period as BillingPeriod }
        : null
    case 'confirm':
      return isPublicProviderId(body.provider) && typeof body.receipt === 'string' && body.receipt.length > 0 && body.receipt.length <= MAX_RECEIPT_CHARS
        ? { action: 'confirm', provider: body.provider, receipt: body.receipt }
        : null
    case 'cancel':
      return { action: 'cancel' }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// POST /api/billing
// ---------------------------------------------------------------------------

export function createBillingHandler(deps: BillingDeps): (request: Request) => Promise<Response> {
  const tag = 'billing'
  return async (request) => {
    // Before anything else: with payments off the endpoint does not exist (no token / body is read).
    if (!deps.paymentsEnabled) return paymentsDisabled()
    if (request.method !== 'POST') return methodNotAllowed()

    const token = bearerToken(request.headers.get('authorization'))
    if (!token) return errorBody(401, BILLING_MESSAGES.unauthorized, 'unauthorized')
    let userId: string | null
    try {
      userId = await deps.verifyUser(token)
    } catch {
      console.warn(`[${tag}] auth check failed`)
      return unavailable()
    }
    if (!userId) return errorBody(401, BILLING_MESSAGES.expired, 'unauthorized')

    if (!deps.rateLimiter.hit(userId)) return errorBody(429, BILLING_MESSAGES.rateLimited, 'rate_limited')

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return badRequest()
    }
    const action = parseBillingAction(body)
    if (!action) return badRequest()

    const store = storeOf(deps)
    if (!store) {
      console.warn(`[${tag}] subscription store is not configured (SUPABASE_SECRET_KEY)`)
      return unavailable()
    }

    let householdId: string
    let entitled: boolean
    try {
      // Only users whose age check says "14 or older" can buy or cancel. Children (same rule as
      // my_age_status) are refused, and so is anyone who has not answered the age check yet.
      const age = await store.ageStatus(userId)
      if (age === 'child') return errorBody(403, BILLING_MESSAGES.childNotAllowed, 'child_not_allowed')
      if (age !== 'adult') return errorBody(403, BILLING_MESSAGES.ageCheckRequired, 'age_check_required')
      const info = await store.forUser(userId)
      if (!info.householdId) return errorBody(403, BILLING_MESSAGES.notMember, 'not_member')
      householdId = info.householdId
      entitled = info.entitled
    } catch (error) {
      console.warn(`[${tag}] subscription lookup failed`, codeOf(error))
      return unavailable()
    }

    try {
      switch (action.action) {
        case 'checkout': {
          if (entitled) return errorBody(409, BILLING_MESSAGES.alreadySubscribed, 'already_subscribed')
          const provider = deps.getProvider('toss')
          if (!provider) return notImplemented()
          const checkout = await provider.createCheckout({
            householdId,
            userId,
            period: action.period,
            successUrl: `${deps.appBaseUrl}/?billing=success`,
            failUrl: `${deps.appBaseUrl}/?billing=fail`,
          })
          return json(200, { ok: true, checkout })
        }
        case 'confirm': {
          const provider = deps.getProvider(action.provider)
          if (!provider) return notImplemented()
          const event = await provider.verifyReceipt({ householdId, userId, receipt: action.receipt })
          return await finishUserEvent(store, event, householdId, tag)
        }
        case 'cancel': {
          if (!entitled) return badRequest(BILLING_MESSAGES.notSubscribed)
          const source = await store.sourceOf(householdId)
          const providerId = source ? PROVIDER_OF_SOURCE[source] : null
          if (!providerId) return badRequest(BILLING_MESSAGES.notCancelableHere)
          const provider = deps.getProvider(providerId)
          if (!provider) return notImplemented()
          const event = await provider.cancel({ householdId, userId })
          return await finishUserEvent(store, event, householdId, tag)
        }
      }
    } catch (error) {
      const mapped = paymentErrorResponse(error, () => badRequest(BILLING_MESSAGES.invalidReceipt))
      if (mapped) {
        if (mapped.status !== 501) console.warn(`[${tag}] ${action.action} failed`, codeOf(error))
        return mapped
      }
      console.warn(`[${tag}] ${action.action} failed`, codeOf(error))
      return unavailable()
    }
  }
}

async function finishUserEvent(store: SubscriptionStore, event: PaymentEvent, householdId: string, tag: string): Promise<Response> {
  if (!isForHousehold(event, householdId)) {
    console.warn(`[${tag}] provider event is for another household`)
    return badRequest(BILLING_MESSAGES.invalidReceipt)
  }
  const outcome = await processEvent(store, event, tag)
  if (outcome.failedCode === 'household_not_found') return errorBody(403, BILLING_MESSAGES.notMember, 'not_member')
  if (outcome.failedCode) return unavailable()
  return json(200, { ok: true, duplicate: outcome.duplicate, applied: outcome.applied, subscription: outcome.subscription })
}

// ---------------------------------------------------------------------------
// POST /api/billing-webhook?provider=toss|appstore
// ---------------------------------------------------------------------------

export function createBillingWebhookHandler(deps: WebhookDeps): (request: Request) => Promise<Response> {
  const tag = 'billing-webhook'
  return async (request) => {
    if (!deps.paymentsEnabled) return paymentsDisabled()
    if (request.method !== 'POST') return methodNotAllowed()

    const providerId = new URL(request.url).searchParams.get('provider')
    if (!isPublicProviderId(providerId)) return badRequest()

    const store = storeOf(deps)
    if (!store) {
      console.warn(`[${tag}] subscription store is not configured (SUPABASE_SECRET_KEY)`)
      return unavailable()
    }
    const provider = deps.getProvider(providerId)
    if (!provider) return notImplemented()

    let rawBody: string
    try {
      rawBody = await request.text()
    } catch {
      return badRequest()
    }
    if (rawBody.length > MAX_WEBHOOK_BODY_CHARS) return badRequest()

    let events: PaymentEvent[]
    try {
      events = await provider.handleWebhook({ headers: request.headers, rawBody })
    } catch (error) {
      const mapped = paymentErrorResponse(error, () => errorBody(400, BILLING_MESSAGES.invalidSignature, 'invalid_signature'))
      console.warn(`[${tag}] ${providerId} webhook rejected`, codeOf(error))
      return mapped ?? unavailable()
    }

    let applied = 0
    let duplicates = 0
    for (const event of events) {
      try {
        const outcome = await processEvent(store, event, tag)
        if (outcome.duplicate) duplicates++
        else if (outcome.applied) applied++
      } catch (error) {
        const raised = error instanceof SubscriptionStoreError ? error.raised : null
        if (raised === 'invalid_event') {
          // The provider sent something we cannot even record; a redelivery would fail the same way.
          console.warn(`[${tag}] event not recorded`, raised)
          continue
        }
        console.warn(`[${tag}] event processing failed`, codeOf(error))
        return unavailable()
      }
    }
    return json(200, { ok: true, applied, duplicates })
  }
}
