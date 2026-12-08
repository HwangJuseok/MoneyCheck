// Subscriptions and payment events in the database (supabase/migrations/0006_subscriptions.sql).
// Uses the service-role client (./serviceClient.ts): the mc_* functions and the tables read here are
// service_role only. Errors carry only the function / table name and the Postgres error code, never the
// database message, the key or the URL (the raised SQL code is kept separately to pick a response).

import type { BillingConfig } from './billingConfig.js'
import { errorCode as pgErrorCode, raisedCode } from './childConsent.js'
import type { HandlerDeps } from './ocrCore.js'
import type { PaymentEvent, PlanId, ProviderId, SubscriptionChange } from './payments/types.js'
import { createServiceClientFromEnv } from './serviceClient.js'

type RpcResult = PromiseLike<{ data: unknown; error: unknown }>

/** The part of the service-role Supabase client this file needs (lets tests pass a fake). */
export interface SubscriptionClient {
  rpc(fn: string, args: Record<string, unknown>): RpcResult
  from(table: string): { select(columns: string): { eq(column: string, value: string): { maybeSingle(): RpcResult } } }
}

/** household_subscriptions.source (0006). */
export type SubscriptionSource = 'web_toss' | 'ios_appstore' | 'manual'

export const SOURCE_OF_PROVIDER: Readonly<Record<ProviderId, SubscriptionSource>> = {
  toss: 'web_toss',
  appstore: 'ios_appstore',
  // Test-only provider (./payments/mock.ts); it imitates the web flow.
  mock: 'web_toss',
}

/** mc_subscription_for_user (0006). householdId null = the user has no 가계부 (always free). */
export interface SubscriptionInfo {
  householdId: string | null
  plan: PlanId
  entitled: boolean
  status: string
  periodEnd: string | null
}

/**
 * The user's age check (user_age_checks, 0005): adult = is_14_plus true, child = false,
 * unchecked = no row yet (the user has not answered the age question).
 */
export type AgeStatus = 'adult' | 'child' | 'unchecked'

export type EventId = string | number
export type EventFinishStatus = 'applied' | 'ignored' | 'failed'

export interface SubscriptionStore {
  forUser(userId: string): Promise<SubscriptionInfo>
  /** user_age_checks.is_14_plus: true → adult, false → child (as my_age_status), no row → unchecked. */
  ageStatus(userId: string): Promise<AgeStatus>
  /** household_subscriptions.source, or null when the household has no subscription row. */
  sourceOf(householdId: string): Promise<SubscriptionSource | null>
  apply(change: SubscriptionChange, source: SubscriptionSource): Promise<Record<string, unknown>>
  /**
   * Idempotent per (provider, eventId): duplicate is true only when the event was already finished as
   * applied / ignored. A row left received / failed comes back with duplicate false so a retry re-processes it.
   */
  recordEvent(event: PaymentEvent): Promise<{ id: EventId; duplicate: boolean }>
  finishEvent(id: EventId, status: EventFinishStatus, errorCode: string | null): Promise<void>
}

export class SubscriptionStoreError extends Error {
  /** The code our SQL function raised (e.g. household_not_found), when it raised one. */
  readonly raised: string | null
  constructor(message: string, raised: string | null = null) {
    super(message)
    this.name = 'SubscriptionStoreError'
    this.raised = raised
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

function fail(what: string, error: unknown): never {
  throw new SubscriptionStoreError(`${what} failed (code ${pgErrorCode(error)})`, raisedCode(error))
}

const SOURCES: readonly SubscriptionSource[] = ['web_toss', 'ios_appstore', 'manual']

export function createSubscriptionStore(client: SubscriptionClient): SubscriptionStore {
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const { data, error } = await client.rpc(fn, args)
    if (error) fail(fn, error)
    return data
  }
  const selectOne = async (table: string, column: string, key: string, value: string): Promise<Record<string, unknown> | null> => {
    const { data, error } = await client.from(table).select(column).eq(key, value).maybeSingle()
    if (error) fail(`${table} lookup`, error)
    return isRecord(data) ? data : null
  }

  return {
    async forUser(userId) {
      const data = await rpc('mc_subscription_for_user', { p_user_id: userId })
      if (!isRecord(data)) throw new SubscriptionStoreError('mc_subscription_for_user returned an unexpected shape')
      const entitled = data.entitled === true
      return {
        householdId: strOrNull(data.household_id),
        // Plus only while entitled (active / grace and not past period_end); anything else is free.
        plan: data.plan === 'plus' && entitled ? 'plus' : 'free',
        entitled,
        status: strOrNull(data.status) ?? 'none',
        periodEnd: strOrNull(data.period_end),
      }
    },

    async ageStatus(userId) {
      const row = await selectOne('user_age_checks', 'is_14_plus', 'user_id', userId)
      if (!row) return 'unchecked'
      if (typeof row.is_14_plus !== 'boolean') throw new SubscriptionStoreError('user_age_checks returned an unexpected shape')
      return row.is_14_plus ? 'adult' : 'child'
    },

    async sourceOf(householdId) {
      const row = await selectOne('household_subscriptions', 'source', 'household_id', householdId)
      if (!row) return null
      return SOURCES.includes(row.source as SubscriptionSource) ? (row.source as SubscriptionSource) : null
    },

    async apply(change, source) {
      const data = await rpc('mc_subscription_apply', {
        p_household_id: change.householdId,
        p_status: change.status,
        p_source: source,
        p_billing_period: change.billingPeriod,
        p_period_start: change.periodStart,
        p_period_end: change.periodEnd,
        p_cancel_at_period_end: change.cancelAtPeriodEnd,
        p_purchaser_user_id: change.purchaserUserId,
      })
      return isRecord(data) ? data : {}
    },

    async recordEvent(event) {
      const data = await rpc('mc_payment_event_record', {
        p_provider: event.provider,
        p_event_id: event.eventId,
        p_event_type: event.type,
        p_household_id: event.householdId,
        p_user_id: event.userId,
        p_amount_krw: event.amountKrw,
        p_payload: event.raw,
      })
      if (!isRecord(data) || (typeof data.id !== 'string' && typeof data.id !== 'number') || typeof data.duplicate !== 'boolean') {
        throw new SubscriptionStoreError('mc_payment_event_record returned an unexpected shape')
      }
      return { id: data.id, duplicate: data.duplicate }
    },

    async finishEvent(id, status, errorCode) {
      await rpc('mc_payment_event_finish', { p_id: id, p_status: status, p_error_code: errorCode })
    },
  }
}

/** Store backed by the service-role key, or null when SUPABASE_URL / SUPABASE_SECRET_KEY are missing. */
export function createSubscriptionStoreFromEnv(env: Record<string, string | undefined> = process.env): SubscriptionStore | null {
  const client = createServiceClientFromEnv(env)
  return client ? createSubscriptionStore(client as unknown as SubscriptionClient) : null
}

/**
 * The plan part of the /api/ocr handler deps. Payments off → {} (no getPlan: the store is never created
 * and 0006 is never called). On → getPlan reads mc_subscription_for_user; a missing store throws (→ 503).
 */
export function ocrPlanDeps(config: BillingConfig, getStore: () => SubscriptionStore | null): Pick<HandlerDeps, 'getPlan' | 'planLimits'> {
  if (!config.paymentsEnabled) return {}
  return {
    async getPlan(userId) {
      const store = getStore()
      if (!store) throw new Error('subscription store is not configured (SUPABASE_SECRET_KEY)')
      return (await store.forUser(userId)).plan
    },
    planLimits: config.planLimits,
  }
}
