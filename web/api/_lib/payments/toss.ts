// Toss Payments (web, automatic billing with a billing key) — STUB. Every method throws
// PaymentError('not_implemented'), which /api/billing answers with 501 "결제는 아직 준비 중이에요."
// Nothing here calls Toss, reads a key or stores card data.
//
// Env the real implementation will read (names only; see web/.env.example, never VITE_ for the secret):
//   TOSS_CLIENT_KEY   public client key (test_ck_… / live_ck_…), returned to the browser in CheckoutSession
//   TOSS_SECRET_KEY   secret key (test_sk_… / live_sk_…), server only, Basic auth "base64(secret + ':')"
//
// TODO(payments, before PAYMENTS_ENABLED is turned on with Toss):
// createCheckout
//   - customerKey: a random, unguessable id per household (NOT the household id or e-mail; Toss
//     recommends UUID-like values). Store it in subscription_provider_refs.customer_key (service_role).
//   - Return { provider: 'toss', params: { clientKey, customerKey, successUrl, failUrl, period } } so the
//     web calls the Toss SDK requestBillingAuth('카드', { customerKey, successUrl, failUrl }).
//   - The amount is decided on the server from the period (4,900 / 49,000 KRW), never from the client.
// verifyReceipt (receipt = authKey from the successUrl query, plus customerKey)
//   - Check customerKey matches subscription_provider_refs for this household (prevents using another
//     household's authKey).
//   - POST https://api.tosspayments.com/v1/billing/authorizations/issue { authKey, customerKey } with the
//     secret key → billingKey. Encrypt the billing key before storing it (subscription_provider_refs.billing_key
//     is plain text in 0006: add pgsodium / Vault or app-level encryption first).
//   - POST /v1/billing/{billingKey} { customerKey, amount, orderId, orderName } for the first charge.
//     orderId: unique per charge (also used as PaymentEvent.eventId, e.g. "toss:payment:<paymentKey>").
//   - Check the response: status === 'DONE', totalAmount === the server-side price, currency KRW.
//   - PaymentEvent.raw: only ids, amounts, status and timestamps; never billingKey, card number or authKey.
// Renewals
//   - Toss does not renew by itself: a scheduled job (Vercel Cron) must charge each active subscription
//     whose current_period_end is near, then call the same event pipeline (record → apply → finish).
// handleWebhook
// TODO(ordering): never apply the webhook body as-is — re-fetch the current billing/payment state from Toss
//   (or ignore events older than household_subscriptions.updated_at) so a retried old event can't roll back a newer renewal.
//   - Toss webhooks are NOT signed with a shared secret for payment status events. Never trust the body:
//     treat the webhook only as a hint and re-fetch the payment with GET /v1/payments/{paymentKey}
//     (secret key) and use that response. For events that carry a `secret` field (virtual account
//     deposits), compare it with the stored value in constant time.
//   - Optionally restrict by Toss's published webhook source IPs (x-forwarded-for on Vercel), as an extra
//     layer only.
//   - Unverifiable input → throw new PaymentError('invalid_signature') (→ 400 invalid_signature).
//   - Event ids: Toss may redeliver; use a stable id (paymentKey + status) so payment_events dedupes it.
// cancel
//   - Billing-key subscriptions are cancelled on our side: stop future charges (cancel_at_period_end = true,
//     status stays active until current_period_end). Optionally DELETE the billing key at period end.
//   - Refunds (POST /v1/payments/{paymentKey}/cancel) follow the refund policy in the paid terms (not
//     written yet, docs/SUBSCRIPTION_PLAN.md §3-5).

import { PaymentError, type PaymentProvider } from './types.js'

const notImplemented = (what: string) => Promise.reject(new PaymentError('not_implemented', `toss ${what} is not implemented`))

export function createTossProvider(): PaymentProvider {
  return {
    id: 'toss',
    createCheckout: () => notImplemented('createCheckout'),
    verifyReceipt: () => notImplemented('verifyReceipt'),
    handleWebhook: () => notImplemented('handleWebhook'),
    cancel: () => notImplemented('cancel'),
  }
}
