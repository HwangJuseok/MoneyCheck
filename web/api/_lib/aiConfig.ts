// AI receipt reading settings in one place: model, effort, usage limits, burst limiter, price conversion.
// Defaults live in DEFAULT_AI_CONFIG; loadAiConfig() applies the server environment variables on top.
//
// Env (server only, Vercel → Settings → Environment Variables):
//   CLAUDE_OCR_MODEL       default claude-haiku-5-5 (chosen 2026-12-08 from docs/model-benchmark.md)
//   CLAUDE_OCR_EFFORT      low | medium | high | xhigh | max (default medium)
//   CLAUDE_OCR_FALLBACKS   "off" disables the server-side refusal fallback
//   AI_KRW_PER_USD         exchange rate used for cost_krw (default 1330)
//   AI_LIMITS              partial JSON merged over the default limits, e.g. {"userDailyImages":10}
//                          (null for a key = no limit for that key)
//   AI_OCR_DISABLED        "1" / "true" → every request gets 429 service_paused, nothing is reserved
//   AI_CONSENT_REQUIRED    "off" → ai_usage_reserve does not check the user's AI consent (default: checked)
//   AGE_CHECK_REQUIRED     "off" → ai_usage_reserve does not require the 14+ / child check (0005; default: required)

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

export function parseEffort(value: string | undefined): Effort {
  const v = value?.trim().toLowerCase()
  return v && (EFFORTS as readonly string[]).includes(v) ? (v as Effort) : 'medium'
}

/** Keys of p_limits for ai_usage_reserve. A missing key means no limit for it. */
export interface AiLimits {
  userDailyImages?: number
  userMonthlyImages?: number
  householdDailyImages?: number
  householdMonthlyImages?: number
  userDailyAttempts?: number
  globalDailyCostKrw?: number
}

export const LIMIT_KEYS = [
  'userDailyImages',
  'userMonthlyImages',
  'householdDailyImages',
  'householdMonthlyImages',
  'userDailyAttempts',
  'globalDailyCostKrw',
] as const satisfies readonly (keyof AiLimits)[]

export interface EscalationStep {
  model: string
  effort: Effort
}

/**
 * Model escalation (configuration only; the handler does NOT implement it yet).
 * Intended behavior: start with steps[0] (a cheap model); if the result hits one of escalateOn.errors,
 * has a transaction below minConfidence, or (emptyResult) has no transactions, retry the image with the
 * next step, at most maxSteps times. Every step is a new ai_usage attempt row with the same request_id
 * and attempt + 1, reserved and finalized like the first one.
 */
export interface EscalationConfig {
  enabled: boolean
  steps: EscalationStep[]
  escalateOn: { errors: ('refusal' | 'parse' | 'max_tokens')[]; minConfidence: number; emptyResult: boolean }
  maxSteps: number
}

export interface AiConfig {
  model: string
  effort: Effort
  /** Send the server-side refusal fallback (only for models that support it). */
  fallbacks: boolean
  maxTokens: number
  krwPerUsd: number
  /** true → every request is answered with 429 service_paused before anything is reserved. */
  disabled: boolean
  /** ai_usage_reserve refuses (403 consent_required) users without an AI consent >= consentMinVersion. */
  consentRequired: boolean
  /** Lowest accepted AI consent version; raise it when the consent text changes materially. */
  consentMinVersion: number
  /**
   * ai_usage_reserve refuses (403) users without an age check (age_check_required), children without an
   * active guardian link (child_inactive) and children without the guardian's AI consent
   * (guardian_ai_consent_required). supabase/migrations/0005.
   */
  ageCheckRequired: boolean
  limits: AiLimits
  /** In-memory, per-instance burst limiter (requests per window per user). */
  burst: { requests: number; windowMs: number }
  escalation: EscalationConfig
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  model: 'claude-haiku-5-5',
  effort: 'medium',
  fallbacks: true,
  maxTokens: 16000,
  krwPerUsd: 1330,
  disabled: false,
  consentRequired: true,
  consentMinVersion: 1,
  ageCheckRequired: true,
  limits: {
    userDailyImages: 20,
    userMonthlyImages: 150,
    householdDailyImages: 40,
    householdMonthlyImages: 300,
    userDailyAttempts: 60,
    globalDailyCostKrw: 5000,
  },
  burst: { requests: 20, windowMs: 600_000 },
  escalation: {
    enabled: false,
    steps: [
      { model: 'claude-haiku-5-5', effort: 'medium' },
      { model: 'claude-sonnet-5-5', effort: 'medium' },
    ],
    escalateOn: { errors: ['refusal', 'parse', 'max_tokens'], minConfidence: 0.6, emptyResult: true },
    maxSteps: 2,
  },
}

type Env = Record<string, string | undefined>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Partial limits JSON (an object of LIMIT_KEYS → number >= 0, or null to remove that key) merged over
 * `defaults`. Never throws: invalid JSON / a non-object gives a copy of the defaults, unknown keys and bad
 * values are ignored, each with a warning naming `name` (the env variable, e.g. AI_LIMITS). Also used for
 * PLAN_AI_LIMITS (./billingConfig.ts).
 */
export function parseLimits(raw: string, defaults: AiLimits, name = 'AI_LIMITS'): AiLimits {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    console.warn(`[ai-config] ${name} is not valid JSON; using the default limits`)
    return { ...defaults }
  }
  if (!isRecord(parsed)) {
    console.warn(`[ai-config] ${name} must be a JSON object; using the default limits`)
    return { ...defaults }
  }
  const limits: AiLimits = { ...defaults }
  for (const [key, value] of Object.entries(parsed)) {
    if (!(LIMIT_KEYS as readonly string[]).includes(key)) {
      console.warn(`[ai-config] ${name}: unknown key ignored`, key)
      continue
    }
    const k = key as keyof AiLimits
    if (value === null) delete limits[k]
    else if (typeof value === 'number' && Number.isFinite(value) && value >= 0) limits[k] = value
    else console.warn(`[ai-config] ${name}: invalid value ignored`, key)
  }
  return limits
}

/** Defaults + environment overrides. Never throws; bad values fall back to the default with a warning. */
export function loadAiConfig(env: Env = process.env): AiConfig {
  const get = (name: string) => env[name]?.trim() ?? ''
  const config: AiConfig = structuredClone(DEFAULT_AI_CONFIG)

  const model = get('CLAUDE_OCR_MODEL')
  if (model) config.model = model
  if (get('CLAUDE_OCR_EFFORT')) config.effort = parseEffort(get('CLAUDE_OCR_EFFORT'))
  if (get('CLAUDE_OCR_FALLBACKS').toLowerCase() === 'off') config.fallbacks = false

  const rate = get('AI_KRW_PER_USD')
  if (rate) {
    const value = Number(rate)
    if (Number.isFinite(value) && value > 0) config.krwPerUsd = value
    else console.warn('[ai-config] AI_KRW_PER_USD is not a positive number; using the default')
  }

  const limits = get('AI_LIMITS')
  if (limits) config.limits = parseLimits(limits, config.limits)

  const disabled = get('AI_OCR_DISABLED').toLowerCase()
  if (disabled === '1' || disabled === 'true') config.disabled = true

  if (get('AI_CONSENT_REQUIRED').toLowerCase() === 'off') config.consentRequired = false
  if (get('AGE_CHECK_REQUIRED').toLowerCase() === 'off') config.ageCheckRequired = false

  return config
}
