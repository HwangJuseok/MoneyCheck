// Claude model prices used to record what each AI receipt read cost (ai_usage rows) and to reserve a
// worst-case amount before calling Claude.
//
// Source: https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-08).
// USD per 1M tokens. Cache write (5 minute TTL) = 1.25 × input. Haiku 5.5 prices are for prompts up to
// 100K tokens, which always holds here (one downscaled image + a short prompt).

export interface ModelPrice {
  /** USD per 1M input tokens. */
  input: number
  /** USD per 1M output tokens. */
  output: number
  /** USD per 1M cache-read input tokens. */
  cacheRead: number
  /** USD per 1M cache-write (5 minute) input tokens. */
  cacheWrite5m: number
  /** Accepts the server-side refusal fallback (beta server-side-fallback-2026-07-01). */
  supportsServerFallback: boolean
}

export const MODEL_CATALOG: Readonly<Record<string, ModelPrice>> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, supportsServerFallback: true },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, supportsServerFallback: true },
  // Haiku 5.5 has no server-side refusal fallback.
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, supportsServerFallback: false },
}

/** Token counts as returned in response.usage (fields may be null or missing). */
export interface TokenUsage {
  input_tokens?: number | null
  output_tokens?: number | null
  cache_read_input_tokens?: number | null
  cache_creation_input_tokens?: number | null
}

/** Typical input for one request: system prompt + one image downscaled to 1600 px + categories. */
export const EST_INPUT_TOKENS = 8000

const MOST_EXPENSIVE: ModelPrice = Object.values(MODEL_CATALOG).reduce((a, b) => (b.input + b.output > a.input + a.output ? b : a))

const warned = new Set<string>()

/**
 * Price of a model. A dated or suffixed id (e.g. "claude-haiku-5-5-20261001") uses the price of the catalog
 * id it starts with. Unknown models are priced as the most expensive catalog entry (warned once per id).
 */
export function priceFor(model: string): ModelPrice {
  const price = MODEL_CATALOG[model]
  if (price) return price
  const prefix = Object.keys(MODEL_CATALOG)
    .filter((id) => model.startsWith(`${id}-`))
    .sort((a, b) => b.length - a.length)[0]
  if (prefix) return MODEL_CATALOG[prefix]
  if (!warned.has(model)) {
    warned.add(model)
    console.warn('[pricing] unknown model, using the most expensive price', model)
  }
  return MOST_EXPENSIVE
}

const n = (v: number | null | undefined): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

const round = (value: number, digits: number): number => {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

/** USD cost of one response (rounded to 1e-6 USD). input_tokens excludes cache reads / writes. */
export function costUsd(model: string, usage: TokenUsage | null | undefined): number {
  if (!usage) return 0
  const p = priceFor(model)
  const usd =
    (n(usage.input_tokens) * p.input +
      n(usage.output_tokens) * p.output +
      n(usage.cache_read_input_tokens) * p.cacheRead +
      n(usage.cache_creation_input_tokens) * p.cacheWrite5m) /
    1_000_000
  return round(usd, 6)
}

/** USD → KRW (rounded to 0.01 KRW). */
export function toKrw(usd: number, krwPerUsd: number): number {
  return round(usd * krwPerUsd, 2)
}

/**
 * Upper bound for one image, reserved before the call: estInputTokens at the full (uncached) input price
 * plus maxTokens of output. Real costs are usually far lower and replace this when the row is finalized.
 */
export function worstCaseCostKrw(model: string, maxTokens: number, krwPerUsd: number, estInputTokens = EST_INPUT_TOKENS): number {
  const p = priceFor(model)
  const usd = (estInputTokens * p.input + maxTokens * p.output) / 1_000_000
  return toKrw(usd, krwPerUsd)
}
