// Payment provider contract (docs/SUBSCRIPTION_PLAN.md §1-3). Server only: never imported by web/src.
// Real providers: ./toss.ts (web, billing key) and ./appstore.ts (iOS, StoreKit 2). Both are stubs that
// throw PaymentError('not_implemented') until payments are really connected. ./mock.ts is for tests only.

export type PlanId = 'free' | 'plus'
export type BillingPeriod = 'monthly' | 'yearly'
export type ProviderId = 'toss' | 'appstore' | 'mock'
export type SubscriptionStatus = 'active' | 'grace' | 'past_due' | 'canceled' | 'expired'

export const PLAN_IDS: readonly PlanId[] = ['free', 'plus']
export const BILLING_PERIODS: readonly BillingPeriod[] = ['monthly', 'yearly']
export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ['active', 'grace', 'past_due', 'canceled', 'expired']

/** The row mc_subscription_apply writes (household_subscriptions, 0006). Times are UTC ISO strings. */
export interface SubscriptionChange {
  householdId: string
  status: SubscriptionStatus
  billingPeriod: BillingPeriod
  periodStart: string
  periodEnd: string
  cancelAtPeriodEnd: boolean
  purchaserUserId: string | null
}

/**
 * One provider event (a payment, renewal, cancel, refund …), already verified by the provider.
 * eventId is the provider's own id: (provider, eventId) is unique in payment_events. A redelivered event
 * that was already applied/ignored is skipped (duplicate); one left received/failed is processed again.
 * change null = nothing to apply (recorded, then finished as 'ignored').
 * raw goes to payment_events.payload: providers must strip secrets (billing keys, card data) from it.
 */
export interface PaymentEvent {
  provider: ProviderId
  eventId: string
  type: string
  householdId: string | null
  userId: string | null
  amountKrw: number | null
  change: SubscriptionChange | null
  raw: Record<string, unknown>
}

/** What the client needs to open the provider's checkout (e.g. Toss customerKey). Never a secret. */
export interface CheckoutSession {
  provider: ProviderId
  params: Record<string, string>
}

export interface PaymentProvider {
  readonly id: ProviderId
  createCheckout(i: { householdId: string; userId: string; period: BillingPeriod; successUrl: string; failUrl: string }): Promise<CheckoutSession>
  /** Verifies a purchase proof sent by our own client (Toss authKey, StoreKit 2 signed transaction). */
  verifyReceipt(i: { householdId: string; userId: string; receipt: string }): Promise<PaymentEvent>
  /** Verifies the signature first (else PaymentError('invalid_signature')), then maps the body to events. */
  handleWebhook(i: { headers: Headers; rawBody: string }): Promise<PaymentEvent[]>
  /** Cancels at the end of the current period. */
  cancel(i: { householdId: string; userId: string }): Promise<PaymentEvent>
}

export type PaymentErrorCode = 'not_implemented' | 'invalid_signature' | 'invalid_receipt' | 'provider_error'

/** Provider failures. The message is for logs only and must never contain keys, tokens or card data. */
export class PaymentError extends Error {
  readonly code: PaymentErrorCode
  constructor(code: PaymentErrorCode, message: string = code) {
    super(message)
    this.name = 'PaymentError'
    this.code = code
  }
}
