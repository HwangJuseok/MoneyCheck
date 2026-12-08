// POST /api/billing-webhook?provider=toss|appstore — payment provider notifications
// (docs/SUBSCRIPTION_PLAN.md §1-4). No user auth: the provider module verifies the signature
// (400 invalid_signature otherwise). Logic and tests: ./_lib/billing.ts. Providers are stubs for now (→ 501).
//
// Env (server only):
//   PAYMENTS_ENABLED      "1" / "true" turns the endpoint on; otherwise 404 payments_disabled
//   SUPABASE_URL          (falls back to VITE_SUPABASE_URL)
//   SUPABASE_SECRET_KEY   required (0006 mc_payment_event_* / mc_subscription_apply) → else 503
//   TOSS_* / APPSTORE_*   read by the real providers once implemented (see web/.env.example)

import { createBillingWebhookHandler } from './_lib/billing.js'
import { paymentsEnabledFrom } from './_lib/billingConfig.js'
import { createProviderRegistry } from './_lib/payments/registry.js'
import { createSubscriptionStoreFromEnv, type SubscriptionStore } from './_lib/subscriptionStore.js'

// Created on first use so a missing / malformed env never breaks loading this module.
let store: SubscriptionStore | null | undefined

const handler = createBillingWebhookHandler({
  paymentsEnabled: paymentsEnabledFrom(process.env),
  getStore() {
    if (store === undefined) store = createSubscriptionStoreFromEnv(process.env)
    return store
  },
  getProvider: createProviderRegistry(),
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
