// POST /api/billing — subscription checkout / confirm / cancel (docs/SUBSCRIPTION_PLAN.md §1-4).
// Body: { action: 'checkout', period: 'monthly' | 'yearly' } | { action: 'confirm', provider: 'toss' | 'appstore', receipt }
//     | { action: 'cancel' }
// Logic and tests: ./_lib/billing.ts. Providers are stubs for now (→ 501 not_implemented).
//
// Env (server only):
//   PAYMENTS_ENABLED           "1" / "true" turns the endpoint on; otherwise 404 payments_disabled
//   SUPABASE_URL               (falls back to VITE_SUPABASE_URL)
//   SUPABASE_PUBLISHABLE_KEY   (falls back to VITE_SUPABASE_ANON_KEY) — verifies the user's token
//   SUPABASE_SECRET_KEY        required (0006 mc_subscription_* / mc_payment_event_*) → else 503
//   APP_BASE_URL               checkout return URLs (default https://mnck.vercel.app)
//   TOSS_* / APPSTORE_*        read by the real providers once implemented (see web/.env.example)

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { BILLING_RATE_LIMIT, createBillingHandler } from './_lib/billing.js'
import { paymentsEnabledFrom } from './_lib/billingConfig.js'
import { DEFAULT_APP_BASE_URL, normalizeBaseUrl } from './_lib/childConsent.js'
import { createRateLimiter } from './_lib/ocrCore.js'
import { createProviderRegistry } from './_lib/payments/registry.js'
import { createSubscriptionStoreFromEnv, type SubscriptionStore } from './_lib/subscriptionStore.js'

const env = (name: string): string => process.env[name]?.trim() ?? ''

// Created on first use so a missing / malformed env never breaks loading this module.
let publicClient: SupabaseClient | null | undefined
let store: SubscriptionStore | null | undefined

function getPublicClient(): SupabaseClient | null {
  if (publicClient === undefined) {
    const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
    const key = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_ANON_KEY')
    publicClient =
      url && key
        ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
        : null
  }
  return publicClient
}

const handler = createBillingHandler({
  paymentsEnabled: paymentsEnabledFrom(process.env),
  async verifyUser(token) {
    const client = getPublicClient()
    if (!client) throw new Error('Supabase env missing')
    const { data, error } = await client.auth.getUser(token)
    if (error || !data.user) return null
    return data.user.id
  },
  getStore() {
    if (store === undefined) store = createSubscriptionStoreFromEnv(process.env)
    return store
  },
  getProvider: createProviderRegistry(),
  rateLimiter: createRateLimiter(BILLING_RATE_LIMIT.requests, BILLING_RATE_LIMIT.windowMs),
  get appBaseUrl() {
    return normalizeBaseUrl(env('APP_BASE_URL') || DEFAULT_APP_BASE_URL)
  },
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
