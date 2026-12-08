// Pure helpers for scripts/model-benchmark.mjs (scoring + per-model summary). Dev only; unit-tested.

import { similarity } from './ocr-fixtures.mjs'

const compact = (s) => (s ?? '').replace(/\s+/g, '').toLowerCase()

/** Nearest-rank percentile; null for an empty list. */
export function percentile(values, p) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)))
  return sorted[rank - 1]
}

const mean = (values) => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length)
const max = (values) => (values.length === 0 ? null : Math.max(...values))

/** 'income' | 'expense' from either the server's type or the fixtures' Korean labels; null when absent. */
export function normalizeType(type) {
  if (type === 'income' || type === '수입') return 'income'
  if (type === 'expense' || type === '지출' || type === '고정 지출') return 'expense'
  return null
}

/** Server transaction (sanitized) → scoring shape. */
export function toScorable(tx) {
  return { amount: tx.amount, date: tx.date, merchant: tx.merchant, type: normalizeType(tx.type), category: tx.categoryKey }
}

/** Best similarity of a result merchant against one accepted string or a list of accepted strings. */
export function merchantSimilarity(expected, got) {
  const options = Array.isArray(expected) ? expected : [expected]
  return options.length === 0 ? 0 : Math.max(...options.map((e) => similarity(e, got)))
}

/**
 * Scores one result list against ONE expected list. Results are matched by amount (preferring a result
 * of the expected type). A transaction counts as correct only when its type matches (when the answer
 * gives a type): amount = amount + type, date / merchant additionally need that.
 */
export function scoreList(expected, results) {
  const pool = [...results]
  let amount = 0
  let date = 0
  let merchant = 0
  let exact = 0
  for (const e of expected) {
    const want = normalizeType(e.type)
    let i = want ? pool.findIndex((r) => r.amount === e.amount && r.type === want) : -1
    if (i < 0) i = pool.findIndex((r) => r.amount === e.amount)
    if (i < 0) continue
    const r = pool.splice(i, 1)[0]
    if (want && r.type !== want) continue
    amount++
    const dateOk = r.date === e.date
    const merchantOk = merchantSimilarity(e.merchant, r.merchant) >= 0.8
    if (dateOk) date++
    if (merchantOk) merchant++
    if (dateOk && merchantOk) exact++
  }
  const extra = pool.length
  return { total: expected.length, amount, date, merchant, exact, extra, imageExact: exact === expected.length && extra === 0 }
}

/** Lexicographic comparison of two equal-length number arrays. */
function compareRank(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

/**
 * Scores against several accepted answers (expectedAny) and keeps the best one: a fully matching answer
 * first, then most fully-correct transactions minus extras; ties go to the longer answer so misses stay
 * visible. An empty answer [] matches only when nothing was returned (anything returned is an extra).
 */
export function scoreAgainst(alternatives, results) {
  let best = null
  for (const expected of alternatives) {
    const s = scoreList(expected, results)
    const rank = [s.imageExact ? 1 : 0, s.exact - s.extra, s.total]
    if (!best || compareRank(rank, best.rank) > 0) best = { rank, score: s }
  }
  return best.score
}

/** Order-independent fingerprint of one result list, for run-to-run agreement. */
export function signature(results) {
  return results
    .map((r) => `${r.amount}|${r.date}|${compact(r.merchant)}|${r.type}`)
    .sort()
    .join(';')
}

/** Image kind for the report: the answer's `kind` when given, else receipt for one transaction, card_app otherwise. */
export function imageKindOf(expected, explicit) {
  if (typeof explicit === 'string' && explicit) return explicit
  return expected.length === 1 ? 'receipt' : 'card_app'
}

/**
 * Images where every successful run produced the same transactions (needs ≥ 2 successful runs).
 * @param {{ imageId: string, ok: boolean, signature: string | null }[]} calls
 */
export function agreement(calls) {
  const byImage = new Map()
  for (const c of calls) {
    if (!c.ok) continue
    if (!byImage.has(c.imageId)) byImage.set(c.imageId, [])
    byImage.get(c.imageId).push(c.signature)
  }
  let compared = 0
  let agreed = 0
  for (const sigs of byImage.values()) {
    if (sigs.length < 2) continue
    compared++
    if (sigs.every((s) => s === sigs[0])) agreed++
  }
  return { agreed, compared }
}

const ratio = (a, b) => (b > 0 ? a / b : null)

function accuracy(calls) {
  const expected = calls.reduce((a, c) => a + c.expectedCount, 0)
  const sum = (key) => calls.reduce((a, c) => a + (c.ok ? (c.score?.[key] ?? 0) : 0), 0)
  return {
    images: calls.length,
    expected,
    amountAcc: ratio(sum('amount'), expected),
    dateAcc: ratio(sum('date'), expected),
    merchantAcc: ratio(sum('merchant'), expected),
    exactAcc: ratio(sum('exact'), expected),
    extra: sum('extra'),
    imageExact: calls.filter((c) => c.ok && c.score?.imageExact).length,
  }
}

/**
 * Per-model summary. Accuracy denominators are the expected transactions of all calls (a failed call
 * counts as all misses), so it is end-to-end accuracy. With expectedAny the chosen answer's length counts.
 * @param {object[]} calls records produced by model-benchmark.mjs
 */
export function summarizeModel(calls) {
  const ok = calls.filter((c) => c.ok)
  const withUsage = calls.filter((c) => c.usage)
  const tokenMean = (key) => mean(withUsage.map((c) => c.usage[key]))
  const kinds = [...new Set(calls.map((c) => c.imageKind))].sort()
  const receipts = ok.filter((c) => c.imageKind === 'receipt')
  const errors = {}
  for (const c of calls) {
    if (c.ok) continue
    const key = [c.error?.name ?? 'Error', c.error?.status ?? '', c.error?.code ?? ''].filter(Boolean).join(' ')
    errors[key] = (errors[key] ?? 0) + 1
  }
  const costByKind = {}
  const accuracyByKind = {}
  for (const kind of kinds) {
    const costs = withUsage.filter((c) => c.imageKind === kind).map((c) => c.costKrw)
    costByKind[kind] = { mean: mean(costs), max: max(costs), n: costs.length }
    accuracyByKind[kind] = accuracy(calls.filter((c) => c.imageKind === kind))
  }
  return {
    calls: calls.length,
    success: ok.length,
    successRate: ratio(ok.length, calls.length),
    ...accuracy(calls),
    accuracyByKind,
    agreement: agreement(calls),
    tokens: {
      input: tokenMean('input'),
      output: tokenMean('output'),
      cacheRead: tokenMean('cacheRead'),
      cacheWrite: tokenMean('cacheWrite'),
    },
    maxOutputTokens: max(withUsage.map((c) => c.usage.output)),
    costKrw: { byKind: costByKind, total: withUsage.reduce((a, c) => a + c.costKrw, 0) },
    latencyMs: { p50: percentile(calls.map((c) => c.latencyMs), 50), max: max(calls.map((c) => c.latencyMs)) },
    responseModels: [...new Set(ok.map((c) => c.responseModel).filter(Boolean))],
    receiptRule: {
      receipts: receipts.length,
      oneTransaction: receipts.filter((c) => c.resultCount === 1).length,
      totalMatch: receipts.filter((c) => c.resultCount === 1 && c.score?.amount === 1).length,
    },
    errors,
  }
}
