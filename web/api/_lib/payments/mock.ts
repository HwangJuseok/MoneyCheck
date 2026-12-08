// In-memory payment provider FOR TESTS ONLY. It is injected into the handlers by tests; the registry
// (./registry.ts) and the api/ entries never create it, so it cannot be reached in a deployment.
// Demo subscriptions are granted with SQL instead (household_subscriptions source 'manual').
//
// Flow it imitates: createCheckout → orderId; verifyReceipt('mock:<orderId>') → payment event;
// handleWebhook with an x-mock-signature header (HMAC-SHA256 of the raw body, see signMockWebhook);
// cancel → cancel-at-period-end event.

import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  BILLING_PERIODS,
  PaymentError,
  SUBSCRIPTION_STATUSES,
  type BillingPeriod,
  type PaymentEvent,
  type PaymentProvider,
  type SubscriptionChange,
  type SubscriptionStatus,
} from './types.js'

export const MOCK_SIGNATURE_HEADER = 'x-mock-signature'
export const MOCK_PRICES_KRW: Readonly<Record<BillingPeriod, number>> = { monthly: 4900, yearly: 49000 }

export function signMockWebhook(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
}

export function addPeriod(startMs: number, period: BillingPeriod): number {
  const d = new Date(startMs)
  if (period === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1)
  else d.setUTCFullYear(d.getUTCFullYear() + 1)
  return d.getTime()
}

export interface MockProvider extends PaymentProvider {
  /** Orders created by createCheckout that were not confirmed yet (for assertions). */
  readonly pendingOrders: ReadonlyMap<string, { householdId: string; userId: string; period: BillingPeriod }>
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

export function createMockProvider(options: { secret?: string; now?: () => number } = {}): MockProvider {
  const secret = options.secret ?? 'mock-webhook-secret'
  const now = options.now ?? Date.now
  const pendingOrders = new Map<string, { householdId: string; userId: string; period: BillingPeriod }>()
  /** Last applied change per household, so cancel knows the current period. */
  const current = new Map<string, SubscriptionChange>()
  let seq = 0

  const remember = (event: PaymentEvent) => {
    if (event.change) current.set(event.change.householdId, event.change)
    return event
  }

  return {
    id: 'mock',
    pendingOrders,

    async createCheckout({ householdId, userId, period, successUrl, failUrl }) {
      const orderId = `mock-order-${++seq}`
      pendingOrders.set(orderId, { householdId, userId, period })
      return { provider: 'mock', params: { orderId, period, amountKrw: String(MOCK_PRICES_KRW[period]), successUrl, failUrl } }
    },

    async verifyReceipt({ householdId, userId, receipt }) {
      const orderId = receipt.startsWith('mock:') ? receipt.slice(5) : ''
      const order = pendingOrders.get(orderId)
      if (!order || order.householdId !== householdId) throw new PaymentError('invalid_receipt', 'unknown mock order')
      pendingOrders.delete(orderId)
      const start = now()
      return remember({
        provider: 'mock',
        eventId: `mock:pay:${orderId}`,
        type: 'payment.done',
        householdId,
        userId,
        amountKrw: MOCK_PRICES_KRW[order.period],
        change: {
          householdId,
          status: 'active',
          billingPeriod: order.period,
          periodStart: new Date(start).toISOString(),
          periodEnd: new Date(addPeriod(start, order.period)).toISOString(),
          cancelAtPeriodEnd: false,
          purchaserUserId: userId,
        },
        raw: { orderId, period: order.period },
      })
    },

    async handleWebhook({ headers, rawBody }) {
      const given = Buffer.from(headers.get(MOCK_SIGNATURE_HEADER) ?? '', 'utf8')
      const expected = Buffer.from(signMockWebhook(rawBody, secret), 'utf8')
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        throw new PaymentError('invalid_signature', 'mock webhook signature mismatch')
      }
      let body: unknown
      try {
        body = JSON.parse(rawBody)
      } catch {
        throw new PaymentError('invalid_signature', 'mock webhook body is not JSON')
      }
      if (!isRecord(body) || !Array.isArray(body.events)) throw new PaymentError('provider_error', 'mock webhook body has no events')
      return body.events.map((e): PaymentEvent => {
        if (!isRecord(e) || !str(e.eventId) || !str(e.type)) throw new PaymentError('provider_error', 'bad mock event')
        const householdId = str(e.householdId)
        const status = e.status as SubscriptionStatus
        const period = e.period as BillingPeriod
        const hasChange =
          householdId !== null && SUBSCRIPTION_STATUSES.includes(status) && BILLING_PERIODS.includes(period) && str(e.periodStart) && str(e.periodEnd)
        return remember({
          provider: 'mock',
          eventId: e.eventId as string,
          type: e.type as string,
          householdId,
          userId: str(e.userId),
          amountKrw: typeof e.amountKrw === 'number' ? e.amountKrw : null,
          change: hasChange
            ? {
                householdId: householdId as string,
                status,
                billingPeriod: period,
                periodStart: e.periodStart as string,
                periodEnd: e.periodEnd as string,
                cancelAtPeriodEnd: e.cancelAtPeriodEnd === true,
                purchaserUserId: str(e.userId),
              }
            : null,
          raw: { eventId: e.eventId, type: e.type },
        })
      })
    },

    async cancel({ householdId, userId }) {
      const sub = current.get(householdId)
      if (!sub) throw new PaymentError('provider_error', 'no mock subscription for this household')
      return remember({
        provider: 'mock',
        eventId: `mock:cancel:${householdId}:${++seq}`,
        type: 'subscription.cancel_requested',
        householdId,
        userId,
        amountKrw: null,
        change: { ...sub, cancelAtPeriodEnd: true },
        raw: { householdId },
      })
    },
  }
}
