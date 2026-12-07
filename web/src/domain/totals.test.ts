import { describe, expect, it } from 'vitest'
import { makeDate } from './dates'
import { makeTx } from './testUtils'
import {
  applyScope,
  budgetStatus,
  dailyTotals,
  dayTransactions,
  defaultPaymentSourceId,
  effectiveHiddenKeys,
  filterChipKeys,
  hasUnassignedTransactions,
  monthTransactions,
  pruneHiddenKeys,
  toggleHiddenKey,
  totals,
  UNASSIGNED_KEY,
} from './totals'
import type { MonthlyConfig, PaymentSource } from './types'

const A = 'aaaaaaaa-0000-4000-8000-000000000001'
const B = 'bbbbbbbb-0000-4000-8000-000000000002'
const C = 'cccccccc-0000-4000-8000-000000000003'

const source = (id: string, over: Partial<PaymentSource> = {}): PaymentSource => ({
  id,
  name: id.slice(0, 1),
  colorHex: '#FF6B6B',
  sortOrder: 0,
  deleted: false,
  clientUpdatedMs: 0,
  ...over,
})

const sources = [source(A, { sortOrder: 0 }), source(B, { deleted: true }), source(C, { sortOrder: 1 })]
const t1 = makeTx({ paymentSourceId: A, amount: 1000 })
const t2 = makeTx({ paymentSourceId: B, amount: 2000 }) // deleted source → unassigned
const t3 = makeTx({ paymentSourceId: null, type: '수입', amount: 5000 })
const t4 = makeTx({ paymentSourceId: 'dddddddd-0000-4000-8000-000000000004', amount: 300 }) // missing source
const t5 = makeTx({ paymentSourceId: A, amount: 9999, deleted: true })
const t6 = makeTx({ paymentSourceId: A.toUpperCase(), amount: 50 })
const all = [t1, t2, t3, t4, t5, t6]

describe('scope filter', () => {
  it('no hidden keys → all live transactions', () => {
    expect(applyScope(all, new Set(), sources).map((t) => t.id)).toEqual([t1, t2, t3, t4, t6].map((t) => t.id))
  })

  it('hiding a source', () => {
    expect(applyScope(all, new Set([A]), sources).map((t) => t.id)).toEqual([t2, t3, t4].map((t) => t.id))
  })

  it('hiding unassigned hides null, deleted and missing sources', () => {
    expect(applyScope(all, new Set([UNASSIGNED_KEY]), sources).map((t) => t.id)).toEqual([t1, t6].map((t) => t.id))
  })

  it('chip keys, toggle reset and defaults', () => {
    expect(hasUnassignedTransactions(all, sources)).toBe(true)
    const chips = filterChipKeys(all, sources)
    expect(chips).toEqual([A, C, UNASSIGNED_KEY])
    expect(filterChipKeys(all, [])).toEqual([])
    expect([...toggleHiddenKey(new Set(), A, chips)]).toEqual([A])
    expect([...toggleHiddenKey(new Set([A]), A, chips)]).toEqual([])
    // Hiding the last visible chip shows everything again.
    expect(toggleHiddenKey(new Set([A, C]), UNASSIGNED_KEY, chips).size).toBe(0)

    expect(defaultPaymentSourceId(new Set([C]), sources, null)).toBe(A)
    expect(defaultPaymentSourceId(new Set(), sources, C)).toBe(C)
    expect(defaultPaymentSourceId(new Set(), sources, B)).toBeNull()
  })
})

describe('scope filter traps', () => {
  it('ignores hidden keys when there are no live payment sources', () => {
    const noSources = [source(A, { deleted: true })]
    expect(applyScope(all, new Set([UNASSIGNED_KEY]), noSources).map((t) => t.id)).toEqual([t1, t2, t3, t4, t6].map((t) => t.id))
    expect(applyScope(all, new Set([UNASSIGNED_KEY, A]), []).map((t) => t.id)).toEqual([t1, t2, t3, t4, t6].map((t) => t.id))
    expect(effectiveHiddenKeys(new Set([UNASSIGNED_KEY]), all, [])).toEqual(new Set())
  })

  it('treats every current chip hidden as none hidden (stale keys do not count)', () => {
    // Chips are A, C, unassigned. B is a deleted source: its key is stale.
    const everyChip = new Set([A, C, UNASSIGNED_KEY])
    expect(applyScope(all, everyChip, sources)).toHaveLength(5)
    expect(applyScope(all, new Set([B, A, C, UNASSIGNED_KEY]), sources)).toHaveLength(5)
    expect(effectiveHiddenKeys(new Set([B, A, C, UNASSIGNED_KEY]), all, sources)).toEqual(new Set())
    // Only a stale key → nothing hidden.
    expect(effectiveHiddenKeys(new Set([B]), all, sources)).toEqual(new Set())
    // Mixed: the stale key is dropped, the live one applies.
    expect(effectiveHiddenKeys(new Set([B, A]), all, sources)).toEqual(new Set([A]))
    expect(applyScope(all, new Set([B, A]), sources).map((t) => t.id)).toEqual([t2, t3, t4].map((t) => t.id))
    // Unassigned chip gone (no unassigned rows): hiding A and C hides every chip → all shown.
    expect(applyScope([t1, t6], new Set([A, C, UNASSIGNED_KEY]), sources)).toHaveLength(2)
  })

  it('prunes hidden keys of deleted / missing sources, keeping unassigned', () => {
    const keys = [A, B, 'dddddddd-0000-4000-8000-000000000004', UNASSIGNED_KEY]
    expect(pruneHiddenKeys(keys, sources)).toEqual([A, UNASSIGNED_KEY])
    const clean = [A, UNASSIGNED_KEY]
    expect(pruneHiddenKeys(clean, sources)).toBe(clean)
  })
})

describe('totals', () => {
  const txs = [
    makeTx({ occurredOn: '2026-12-01', type: '수입', amount: 3_000_000 }),
    makeTx({ occurredOn: '2026-12-01', type: '지출', amount: 12_000 }),
    makeTx({ occurredOn: '2026-12-05', type: '고정 지출', amount: 500_000 }),
    makeTx({ occurredOn: '2026-11-30', type: '지출', amount: 7_000 }),
    makeTx({ occurredOn: '2025-12-01', type: '수입', amount: 99 }),
    makeTx({ occurredOn: '2026-12-02', type: '지출', amount: 1, deleted: true }),
  ]

  it('month / day / totals', () => {
    const date = makeDate(2026, 12, 7)
    expect(monthTransactions(txs, date)).toHaveLength(3)
    expect(dayTransactions(txs, makeDate(2026, 12, 1))).toHaveLength(2)
    expect(totals(txs, date)).toEqual({
      income: 3_000_000,
      expense: 512_000,
      fixedExpense: 500_000,
      monthlyNet: 2_488_000,
      yearlyNet: 2_481_000,
    })
  })

  it('dailyTotals', () => {
    const map = dailyTotals(txs, [makeDate(2026, 11, 30), makeDate(2026, 12, 1), makeDate(2026, 12, 2)])
    expect(map.get('2026-12-01')).toEqual({ income: 3_000_000, expense: 12_000 })
    expect(map.get('2026-11-30')).toEqual({ income: 0, expense: 7_000 })
    expect(map.has('2026-12-02')).toBe(false)
    expect(map.has('2026-12-05')).toBe(false)
  })

  it('budgetStatus uses defaults without a config', () => {
    const s = budgetStatus(makeDate(2026, 12, 7), [], [
      makeTx({ occurredOn: '2026-11-25', amount: 100_000 }),
      makeTx({ occurredOn: '2026-12-24', amount: 150_000, type: '고정 지출' }),
      makeTx({ occurredOn: '2026-11-24', amount: 1 }),
      makeTx({ occurredOn: '2026-12-25', amount: 1 }),
      makeTx({ occurredOn: '2026-12-01', amount: 999, type: '수입' }),
    ])
    expect(s).toEqual({
      budget: 1_000_000,
      spent: 250_000,
      progress: 0.25,
      remaining: 750_000,
      startKey: '2026-11-25',
      endKey: '2026-12-24',
    })
  })

  it('budgetStatus uses the month config', () => {
    const configs: MonthlyConfig[] = [
      { yearMonth: '2026-12', salaryDay: 10, budget: 500_000, deleted: false, clientUpdatedMs: 0 },
      { yearMonth: '2026-11', salaryDay: 1, budget: 1, deleted: false, clientUpdatedMs: 0 },
    ]
    const s = budgetStatus(makeDate(2026, 12, 7), configs, [makeTx({ occurredOn: '2026-11-10', amount: 50_000 })])
    expect(s.startKey).toBe('2026-11-10')
    expect(s.endKey).toBe('2026-12-09')
    expect(s.budget).toBe(500_000)
    expect(s.progress).toBe(0.1)
    const deleted = configs.map((c) => ({ ...c, deleted: true }))
    expect(budgetStatus(makeDate(2026, 12, 7), deleted, []).budget).toBe(1_000_000)
  })
})
