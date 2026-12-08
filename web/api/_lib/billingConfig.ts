// Subscription plan settings (docs/SUBSCRIPTION_PLAN.md §1-2, §1-5). Server only.
//
// Env (Vercel → Settings → Environment Variables):
//   PAYMENTS_ENABLED   "1" / "true" turns on plans: /api/ocr looks up the household's plan
//                      (mc_subscription_for_user, migration 0006) and uses the plan's monthly limits,
//                      and /api/billing + /api/billing-webhook answer. Anything else (default) = off:
//                      everything behaves as before plans existed and 0006 is never called.
//   PLAN_AI_LIMITS     partial JSON per plan merged over DEFAULT_PLAN_LIMITS, e.g.
//                      {"free":{"householdMonthlyImages":20},"plus":{"userMonthlyImages":300}}
//                      (keys as in AI_LIMITS; validated by aiConfig.parseLimits). A null value removes
//                      the plan's override for that key, so AI_LIMITS' value applies.
// Daily, attempt and global cost limits are not part of a plan: they stay as AI_LIMITS sets them.

import { parseLimits, type AiLimits } from './aiConfig.js'
import { PLAN_IDS, type PlanId } from './payments/types.js'

export type PlanLimits = Readonly<Record<PlanId, AiLimits>>

/**
 * free: 30 a month for the household together, and 30 for a user without a household (the household
 * limit is skipped for them). plus: 200 for the household.
 */
export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  free: { householdMonthlyImages: 30, userMonthlyImages: 30 },
  plus: { householdMonthlyImages: 200, userMonthlyImages: 200 },
}

export interface BillingConfig {
  paymentsEnabled: boolean
  planLimits: PlanLimits
}

type Env = Record<string, string | undefined>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Only "1" or "true" (any case, surrounding spaces ignored) turns payments on. */
export function paymentsEnabledFrom(env: Env = process.env): boolean {
  const v = env.PAYMENTS_ENABLED?.trim().toLowerCase() ?? ''
  return v === '1' || v === 'true'
}

/** DEFAULT_PLAN_LIMITS with PLAN_AI_LIMITS applied. Never throws; bad input warns and keeps the defaults. */
export function parsePlanLimits(raw: string, defaults: PlanLimits = DEFAULT_PLAN_LIMITS): PlanLimits {
  const out: Record<PlanId, AiLimits> = { free: { ...defaults.free }, plus: { ...defaults.plus } }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    console.warn('[billing-config] PLAN_AI_LIMITS is not valid JSON; using the default plan limits')
    return out
  }
  if (!isRecord(parsed)) {
    console.warn('[billing-config] PLAN_AI_LIMITS must be a JSON object; using the default plan limits')
    return out
  }
  for (const [plan, value] of Object.entries(parsed)) {
    if (!(PLAN_IDS as readonly string[]).includes(plan)) {
      console.warn('[billing-config] PLAN_AI_LIMITS: unknown plan ignored', plan)
      continue
    }
    const id = plan as PlanId
    out[id] = parseLimits(JSON.stringify(value), defaults[id], `PLAN_AI_LIMITS.${id}`)
  }
  return out
}

export function loadBillingConfig(env: Env = process.env): BillingConfig {
  const raw = env.PLAN_AI_LIMITS?.trim() ?? ''
  return { paymentsEnabled: paymentsEnabledFrom(env), planLimits: parsePlanLimits(raw || '{}') }
}

/** The limits ai_usage_reserve gets for a plan: AI_LIMITS with the plan's keys on top. */
export function effectiveLimits(base: AiLimits, plan: PlanId, planLimits: PlanLimits = DEFAULT_PLAN_LIMITS): AiLimits {
  return { ...base, ...planLimits[plan] }
}
