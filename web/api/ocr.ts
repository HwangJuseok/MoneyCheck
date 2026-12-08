// POST /api/ocr — Vercel Node function. Reads receipts / card-app / budgeting-app screenshots with Claude
// and returns the individual transactions. Logic and tests live in ./_lib (not deployed as functions).
//
// Env (server only, set in Vercel → Settings → Environment Variables):
//   ANTHROPIC_API_KEY          required, read by the SDK. Never put it in a VITE_ variable or the iOS app.
//   SUPABASE_URL               (falls back to VITE_SUPABASE_URL)
//   SUPABASE_PUBLISHABLE_KEY   (falls back to VITE_SUPABASE_ANON_KEY) — verifies the user's token
//   SUPABASE_SECRET_KEY        sb_secret_… — required for the usage ledger (ai_usage_reserve / _finalize).
//                              Without it every request gets 503 usage_unavailable and Claude is not called.
//   CLAUDE_OCR_MODEL, CLAUDE_OCR_EFFORT, CLAUDE_OCR_FALLBACKS, AI_KRW_PER_USD, AI_LIMITS, AI_OCR_DISABLED,
//   AI_CONSENT_REQUIRED
//                              see ./_lib/aiConfig.ts
//   PAYMENTS_ENABLED, PLAN_AI_LIMITS
//                              see ./_lib/billingConfig.ts. Off (default): plans are never looked up.
//                              On: the household's plan (mc_subscription_for_user, migration 0006) sets
//                              the monthly limits; a failed lookup is 503 usage_unavailable.
//
// Local dev: `npm run dev` (Vite) does not serve /api. Use `vercel dev` in web/ to run it locally;
// otherwise the web client gets a 404 here and falls back to on-device OCR.

import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { loadAiConfig } from './_lib/aiConfig.js'
import { loadBillingConfig } from './_lib/billingConfig.js'
import { createOcrHandler, createRateLimiter } from './_lib/ocrCore.js'
import { createSubscriptionStoreFromEnv, ocrPlanDeps, type SubscriptionStore } from './_lib/subscriptionStore.js'
import { createUsageStoreFromEnv, type UsageStore } from './_lib/usageStore.js'

const env = (name: string): string => process.env[name]?.trim() ?? ''

const supabaseUrl = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
const supabaseKey = env('SUPABASE_PUBLISHABLE_KEY') || env('VITE_SUPABASE_ANON_KEY')

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null

const config = loadAiConfig(process.env)
const billing = loadBillingConfig(process.env)

let anthropic: Anthropic | null = null
// Created on first use so a missing / malformed env never breaks loading this module.
let usageStore: UsageStore | null | undefined
let subscriptionStore: SubscriptionStore | null | undefined

const handler = createOcrHandler({
  async verifyUser(token) {
    if (!supabase) throw new Error('Supabase env missing')
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user) return null
    return data.user.id
  },
  getClient() {
    if (!env('ANTHROPIC_API_KEY')) return null
    // Reads ANTHROPIC_API_KEY from the environment. The function may run 60 s (vercel.json maxDuration).
    // Worst case per image: 27 s + one retry of 27 s + the SDK's short backoff ≈ 55 s, plus auth and the
    // usage ledger. So we still answer before the limit and the client can fall back to on-device OCR.
    // (A retry-after header longer than a few seconds on a 429 / 529 could still push past it.)
    anthropic ??= new Anthropic({ timeout: 27_000, maxRetries: 1 })
    return anthropic
  },
  getUsageStore() {
    if (usageStore === undefined) usageStore = createUsageStoreFromEnv(process.env)
    return usageStore
  },
  rateLimiter: createRateLimiter(config.burst.requests, config.burst.windowMs),
  config,
  // Only with PAYMENTS_ENABLED on; off, getPlan is not passed and nothing about plans happens.
  ...ocrPlanDeps(billing, () => {
    if (subscriptionStore === undefined) subscriptionStore = createSubscriptionStoreFromEnv(process.env)
    return subscriptionStore
  }),
})

export function POST(request: Request): Promise<Response> {
  return handler(request)
}
