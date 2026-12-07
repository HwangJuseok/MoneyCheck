import { describe, expect, it } from 'vitest'
import {
  ALL_GROUP_KEY,
  applyTabScope,
  budgetPeriodBasis,
  defaultPaymentSourceIdForTab,
  displayOrderedSources,
  effectiveGroupKey,
  groupBudgetFor,
  sortedGroups,
  tabChipKeys,
  tabEffectiveHiddenKeys,
  tabSources,
  toggleAllInTab,
} from './groups'
import { makeGroup, makeGroupBudget, makeSource, makeTx } from './testUtils'
import {
  allChipsHidden,
  applyScope,
  defaultPaymentSourceId,
  effectiveHiddenKeys,
  filterChipKeys,
  sortedPaymentSources,
  toggleHiddenKey,
  UNASSIGNED_KEY,
} from './totals'
import type { HouseholdSetting } from './types'

const G1 = '99999999-0000-4000-8000-000000000001' // 주석
const G2 = '99999999-0000-4000-8000-000000000002' // 예주
const GD = '99999999-0000-4000-8000-0000000000dd' // deleted group

const A = 'aaaaaaaa-0000-4000-8000-000000000001' // G1
const B = 'bbbbbbbb-0000-4000-8000-000000000002' // G2
const C = 'cccccccc-0000-4000-8000-000000000003' // G1
const D = 'dddddddd-0000-4000-8000-000000000004' // no group
const E = 'eeeeeeee-0000-4000-8000-000000000005' // deleted group → no group

const groups = [
  makeGroup(G2, { name: '예주', sortOrder: 1 }),
  makeGroup(G1, { name: '주석', sortOrder: 0, defaultBudget: 500_000 }),
  makeGroup(GD, { name: '옛날', sortOrder: -1, deleted: true }),
]
const sources = [
  makeSource(D, { name: '현금', sortOrder: 0 }),
  makeSource(A, { name: '주석카드', sortOrder: 3, groupId: G1 }),
  makeSource(B, { name: '예주카드', sortOrder: 1, groupId: G2.toUpperCase() }),
  makeSource(C, { name: '주석현금', sortOrder: 2, groupId: G1 }),
  makeSource(E, { name: '옛카드', sortOrder: 4, groupId: GD }),
  makeSource('ffffffff-0000-4000-8000-000000000006', { name: '지운분류', groupId: G1, deleted: true }),
]
const tA = makeTx({ paymentSourceId: A, amount: 1 })
const tB = makeTx({ paymentSourceId: B, amount: 2 })
const tC = makeTx({ paymentSourceId: C, amount: 4 })
const tD = makeTx({ paymentSourceId: D, amount: 8 })
const tE = makeTx({ paymentSourceId: E, amount: 16 })
const tU = makeTx({ paymentSourceId: null, amount: 32 })
const tX = makeTx({ paymentSourceId: A, amount: 64, deleted: true })
const txs = [tA, tB, tC, tD, tE, tU, tX]
const ids = (list: { id: string }[]) => list.map((t) => t.id)

describe('group order and tabs', () => {
  it('sorts live groups and resolves the tab key', () => {
    expect(sortedGroups(groups).map((g) => g.id)).toEqual([G1, G2])
    expect(effectiveGroupKey(G1.toUpperCase(), groups)).toBe(G1)
    expect(effectiveGroupKey('all', groups)).toBe(ALL_GROUP_KEY)
    expect(effectiveGroupKey(null, groups)).toBe(ALL_GROUP_KEY)
    // Deleted / unknown groups → "all".
    expect(effectiveGroupKey(GD, groups)).toBe(ALL_GROUP_KEY)
    expect(effectiveGroupKey('12345678-0000-4000-8000-000000000000', groups)).toBe(ALL_GROUP_KEY)
  })

  it('orders sources by group order, sortOrder, name; no-group sources last', () => {
    expect(ids(displayOrderedSources(sources, groups))).toEqual([C, A, B, D, E])
    // Without live groups: same as sortedPaymentSources.
    expect(ids(displayOrderedSources(sources, []))).toEqual(ids(sortedPaymentSources(sources)))
    expect(ids(displayOrderedSources(sources, [groups[2]]))).toEqual(ids(sortedPaymentSources(sources)))
  })

  it('tab sources', () => {
    expect(ids(tabSources(sources, groups, ALL_GROUP_KEY))).toEqual([C, A, B, D, E])
    expect(ids(tabSources(sources, groups, G1))).toEqual([C, A])
    expect(ids(tabSources(sources, groups, G2))).toEqual([B])
    // A deleted group's tab is "all"; its sources count as "no group".
    expect(ids(tabSources(sources, groups, GD))).toEqual([C, A, B, D, E])
  })

  it('tab chip keys: all = allKeys (+ unassigned), group = its sources only', () => {
    expect(tabChipKeys(txs, sources, groups, ALL_GROUP_KEY)).toEqual([C, A, B, D, E, UNASSIGNED_KEY])
    expect(tabChipKeys(txs, sources, groups, G1)).toEqual([C, A])
    expect(tabChipKeys(txs, sources, groups, G2)).toEqual([B])
    // Same key set as filterChipKeys for "all".
    expect(new Set(tabChipKeys(txs, sources, groups, ALL_GROUP_KEY))).toEqual(new Set(filterChipKeys(txs, sources)))
    // Group without sources → no chips.
    const empty = [...groups, makeGroup('99999999-0000-4000-8000-000000000003', { sortOrder: 5 })]
    expect(tabChipKeys(txs, sources, empty, '99999999-0000-4000-8000-000000000003')).toEqual([])
    expect(tabChipKeys(txs, [], groups, ALL_GROUP_KEY)).toEqual([])
  })
})

describe('tab scope', () => {
  it('"all" tab matches applyScope / effectiveHiddenKeys', () => {
    for (const hidden of [new Set<string>(), new Set([A]), new Set([UNASSIGNED_KEY, B]), new Set([A, B, C, D, E, UNASSIGNED_KEY])]) {
      expect(applyTabScope(txs, hidden, sources, groups, ALL_GROUP_KEY)).toEqual(applyScope(txs, hidden, sources))
      expect(tabEffectiveHiddenKeys(hidden, txs, sources, groups, ALL_GROUP_KEY)).toEqual(effectiveHiddenKeys(hidden, txs, sources))
    }
  })

  it('group tab shows only that group, minus hidden keys', () => {
    expect(ids(applyTabScope(txs, [], sources, groups, G1))).toEqual(ids([tA, tC]))
    expect(ids(applyTabScope(txs, [A], sources, groups, G1))).toEqual(ids([tC]))
    // Other tabs' hidden keys do not matter here.
    expect(ids(applyTabScope(txs, [B, UNASSIGNED_KEY, D], sources, groups, G1))).toEqual(ids([tA, tC]))
    expect(applyTabScope(txs, [A, C], sources, groups, G1)).toEqual([])
    expect(ids(applyTabScope(txs, [], sources, groups, G2))).toEqual(ids([tB]))
    // Deleted group id → "all" tab.
    expect(applyTabScope(txs, [], sources, groups, GD)).toEqual(applyScope(txs, new Set(), sources))
  })

  it('effective hidden keys of a tab = H ∩ tabKeys', () => {
    const H = [A, B, UNASSIGNED_KEY, 'stale']
    expect(tabEffectiveHiddenKeys(H, txs, sources, groups, G1)).toEqual(new Set([A]))
    expect(tabEffectiveHiddenKeys(H, txs, sources, groups, G2)).toEqual(new Set([B]))
    expect(tabEffectiveHiddenKeys(H, txs, sources, groups, ALL_GROUP_KEY)).toEqual(new Set([A, B, UNASSIGNED_KEY]))
    const all = tabEffectiveHiddenKeys([A, C], txs, sources, groups, G1)
    expect(allChipsHidden(all, tabChipKeys(txs, sources, groups, G1))).toBe(true)
  })
})

describe('chip toggles keep other tabs keys', () => {
  it('"전체" chip in a group tab only adds / removes that tab\'s keys', () => {
    const g1Keys = tabChipKeys(txs, sources, groups, G1)
    // Other tab keys hidden, nothing of G1 hidden → hide G1's chips, keep the rest.
    expect(toggleAllInTab([B, UNASSIGNED_KEY], g1Keys)).toEqual([B, UNASSIGNED_KEY, C, A])
    // Some of G1 hidden → show G1's chips, keep the rest.
    expect(toggleAllInTab([B, A, UNASSIGNED_KEY], g1Keys)).toEqual([B, UNASSIGNED_KEY])
    // All of G1 hidden → show them.
    expect(toggleAllInTab([C, A, D], g1Keys)).toEqual([D])
    // "all" tab: same as the old toggle (nothing hidden ↔ every chip hidden).
    const allKeys = tabChipKeys(txs, sources, groups, ALL_GROUP_KEY)
    expect(toggleAllInTab([], allKeys)).toEqual(allKeys)
    expect(toggleAllInTab([A], allKeys)).toEqual([])
    // No chips in the tab: no-op.
    expect(toggleAllInTab([A, 'x'], [])).toEqual([A, 'x'])
  })

  it('a single chip toggle changes only that key', () => {
    expect([...toggleHiddenKey(new Set([B, UNASSIGNED_KEY]), A)]).toEqual([B, UNASSIGNED_KEY, A])
    expect([...toggleHiddenKey(new Set([B, A, UNASSIGNED_KEY]), A)]).toEqual([B, UNASSIGNED_KEY])
  })
})

describe('default source for a tab', () => {
  it('"all" tab matches defaultPaymentSourceId', () => {
    const cases: [string[], string | null][] = [
      [[], null],
      [[], C],
      [[A, B, C, D], null],
      [[A, B, C, D], A],
      [[A, B, C, D, E], C],
    ]
    for (const [hidden, last] of cases) {
      const set = new Set(hidden)
      expect(defaultPaymentSourceIdForTab(set, sources, groups, ALL_GROUP_KEY, last)).toBe(
        defaultPaymentSourceId(effectiveHiddenKeys(set, txs, sources), sources, last),
      )
    }
    expect(defaultPaymentSourceIdForTab([A, B, C, D], sources, groups, ALL_GROUP_KEY, null)).toBe(E)
  })

  it('group tab: single visible source of the tab, else last used only when it belongs to the tab', () => {
    expect(defaultPaymentSourceIdForTab([], sources, groups, G2, null)).toBe(B)
    expect(defaultPaymentSourceIdForTab([A], sources, groups, G1, null)).toBe(C)
    // Hidden keys of other tabs do not count.
    expect(defaultPaymentSourceIdForTab([B, D, E], sources, groups, G1, null)).toBeNull()
    expect(defaultPaymentSourceIdForTab([], sources, groups, G1, A)).toBe(A)
    expect(defaultPaymentSourceIdForTab([], sources, groups, G1, D)).toBeNull()
    expect(defaultPaymentSourceIdForTab([A, C], sources, groups, G1, B)).toBeNull()
    expect(defaultPaymentSourceIdForTab([A, C], sources, groups, G1, C)).toBe(C)
  })
})

describe('group budgets and basis', () => {
  const budgets = [
    makeGroupBudget(G1, '2026-12', 300_000),
    makeGroupBudget(G1, '2026-11', null),
    makeGroupBudget(G2, '2026-12', 0),
    makeGroupBudget(GD, '2026-12', 999),
  ]

  it('month override ?? default; null override → default; deleted group → 0', () => {
    expect(groupBudgetFor(G1, '2026-12', groups, budgets)).toBe(300_000)
    expect(groupBudgetFor(G1, '2026-11', groups, budgets)).toBe(500_000)
    expect(groupBudgetFor(G1, '2027-01', groups, budgets)).toBe(500_000)
    expect(groupBudgetFor(G1.toUpperCase(), '2026-12', groups, budgets)).toBe(300_000)
    // An override of 0 is a value (0 = not set), not "use the default".
    expect(groupBudgetFor(G2, '2026-12', groups, budgets)).toBe(0)
    expect(groupBudgetFor(G2, '2026-10', groups, budgets)).toBe(0)
    expect(groupBudgetFor(GD, '2026-12', groups, budgets)).toBe(0)
    expect(groupBudgetFor('12345678-0000-4000-8000-000000000000', '2026-12', groups, budgets)).toBe(0)
  })

  it('budget period basis from household settings', () => {
    const setting = (value: string, deleted = false): HouseholdSetting => ({ key: 'budget_period_basis', value, deleted, clientUpdatedMs: 1 })
    expect(budgetPeriodBasis([])).toBe('salary')
    expect(budgetPeriodBasis([setting('calendar')])).toBe('calendar')
    expect(budgetPeriodBasis([setting('salary')])).toBe('salary')
    expect(budgetPeriodBasis([setting('weird')])).toBe('salary')
    expect(budgetPeriodBasis([setting('calendar', true)])).toBe('salary')
    expect(budgetPeriodBasis([{ key: 'other', value: 'calendar', deleted: false, clientUpdatedMs: 1 }])).toBe('salary')
  })
})
