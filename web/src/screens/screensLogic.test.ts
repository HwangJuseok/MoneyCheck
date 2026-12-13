import { describe, expect, it } from 'vitest'
import { ALL_GROUP_KEY, applyTabScope, availableCategories, customKey, makeDate, resolveCategory, type CategoryDef, type PaymentSource } from '../domain'
import { makeGroup, makeSource, makeTx } from '../domain/testUtils'
import { categorySummaries, graphTransactions, percentText, periodRange, periodTitle, shiftPeriod, startOfWeek } from './GraphSheet.logic'
import { daySections, signedNet } from './ListSheet.logic'
import { EMPTY_CRITERIA, searchCategories, searchTransactions } from './SearchSheet.logic'
import {
  AMOUNT_ERROR,
  DATES_ERROR,
  buildDrafts,
  categoryForType,
  editPatch,
  toggleDateKey,
  validateForm,
  type FormValues,
} from './TransactionForm.logic'

const cafe: CategoryDef = {
  id: 'aaaaaaaa-0000-4000-8000-000000000001',
  name: '카페',
  iconName: 'cup.and.saucer.fill',
  kind: '지출',
  colorHex: '#A55EEA',
  sortOrder: 0,
  deleted: false,
  clientUpdatedMs: 1,
}
const bonusLike: CategoryDef = { ...cafe, id: 'aaaaaaaa-0000-4000-8000-000000000002', name: '용돈', kind: '수입' }
const defs = [cafe, bonusLike]
const resolve = (key: string) => resolveCategory(key, defs)
const dad: PaymentSource = { id: 'bbbbbbbb-0000-4000-8000-000000000001', name: '아빠카드', colorHex: '#FF6B6B', sortOrder: 0, deleted: false, clientUpdatedMs: 1 }

const values: FormValues = {
  type: '지출',
  amount: 5000,
  category: '식비',
  memo: '점심',
  paymentSourceId: dad.id,
  isRecurring: false,
}

describe('TransactionForm.logic', () => {
  it('keeps the category on type change when available, else picks the first', () => {
    const income = availableCategories('수입', defs)
    const fixed = availableCategories('고정 지출', defs)
    expect(categoryForType('식비', income, resolve)).toBe('월급')
    expect(categoryForType('식비', fixed, resolve)).toBe('식비')
    expect(categoryForType('기타', income, resolve)).toBe('기타')
    expect(categoryForType(customKey(cafe.id), fixed, resolve)).toBe(customKey(cafe.id))
    expect(categoryForType(customKey(cafe.id), income, resolve)).toBe('월급')
  })

  it('keeps an unresolvable stored key (shown as 기타) on type change', () => {
    const stale = 'custom:deadbeef-0000-4000-8000-000000000000'
    expect(categoryForType(stale, availableCategories('수입', defs), resolve)).toBe(stale)
  })

  it('validates amount and dates', () => {
    expect(validateForm({ amount: 0 }, false, [])).toBe(AMOUNT_ERROR)
    expect(validateForm({ amount: -5 }, false, [])).toBe(AMOUNT_ERROR)
    expect(validateForm({ amount: 10 }, true, [])).toBe(DATES_ERROR)
    expect(validateForm({ amount: 10 }, true, ['2026-12-01'])).toBeNull()
    expect(validateForm({ amount: 10 }, false, [])).toBeNull()
  })

  it('toggles date keys sorted', () => {
    expect(toggleDateKey(['2026-12-05'], '2026-12-01')).toEqual(['2026-12-01', '2026-12-05'])
    expect(toggleDateKey(['2026-12-01', '2026-12-05'], '2026-12-01')).toEqual(['2026-12-05'])
  })

  it('builds one draft per unique date, sorted', () => {
    const drafts = buildDrafts(values, ['2026-12-09', '2026-12-01', '2026-12-09'])
    expect(drafts.map((d) => d.occurredOn)).toEqual(['2026-12-01', '2026-12-09'])
    expect(drafts[0]).toEqual({
      occurredOn: '2026-12-01',
      type: '지출',
      amount: 5000,
      category: '식비',
      memo: '점심',
      paymentSourceId: dad.id,
      isRecurring: false,
    })
  })

  it('builds the edit patch and handles the repeat flags', () => {
    const applied = makeTx({ isRecurring: true, isAppliedRecurring: true })
    expect(editPatch(applied, { ...values, isRecurring: true }, '2026-12-02').isAppliedRecurring).toBeUndefined()
    expect(editPatch(applied, { ...values, isRecurring: false }, '2026-12-02').isAppliedRecurring).toBe(false)
    const plain = makeTx()
    const patch = editPatch(plain, { ...values, isRecurring: true }, '2026-12-02')
    expect(patch).toMatchObject({ occurredOn: '2026-12-02', isRecurring: true, isAppliedRecurring: false, category: '식비' })
  })
})

describe('ListSheet.logic', () => {
  it('groups the month by day, newest first, with net totals', () => {
    const txs = [
      makeTx({ occurredOn: '2026-12-01', type: '수입', amount: 3000 }),
      makeTx({ occurredOn: '2026-12-01', type: '지출', amount: 1000 }),
      makeTx({ occurredOn: '2026-12-07', type: '고정 지출', amount: 500 }),
      makeTx({ occurredOn: '2026-11-30', amount: 9 }),
      makeTx({ occurredOn: '2026-12-03', deleted: true }),
    ]
    const sections = daySections(txs, makeDate(2026, 12, 15))
    expect(sections.map((s) => s.key)).toEqual(['2026-12-07', '2026-12-01'])
    expect(sections.map((s) => s.net)).toEqual([-500, 2000])
    expect(sections[1].transactions).toHaveLength(2)
  })

  it('formats signed net', () => {
    expect(signedNet(2000)).toBe('+2,000원')
    expect(signedNet(0)).toBe('+0원')
    expect(signedNet(-1500)).toBe('-1,500원')
  })
})

describe('GraphSheet.logic', () => {
  const mon = makeDate(2026, 12, 7) // Monday

  it('computes week ranges for both start weekdays', () => {
    expect(dayKeyOf(startOfWeek(mon, 1))).toBe('2026-12-06')
    expect(dayKeyOf(startOfWeek(mon, 2))).toBe('2026-12-07')
    expect(dayKeyOf(startOfWeek(makeDate(2026, 12, 6), 2))).toBe('2026-11-30')
    expect(periodRange('주간', mon, 1)).toMatchObject({ startKey: '2026-12-06', endKey: '2026-12-12' })
    expect(periodTitle('주간', mon, 2)).toBe('12월 7일 ~ 12월 13일')
  })

  it('computes month and year ranges and titles', () => {
    expect(periodRange('월간', mon, 1)).toMatchObject({ startKey: '2026-12-01', endKey: '2026-12-31' })
    expect(periodRange('년간', mon, 1)).toMatchObject({ startKey: '2026-01-01', endKey: '2026-12-31' })
    expect(periodTitle('월간', mon, 1)).toBe('2026년 12월')
    expect(periodTitle('년간', mon, 1)).toBe('2026년')
  })

  it('shifts periods', () => {
    expect(dayKeyOf(shiftPeriod('주간', mon, -1))).toBe('2026-11-30')
    expect(dayKeyOf(shiftPeriod('월간', makeDate(2026, 3, 31), -1))).toBe('2026-02-28')
    expect(dayKeyOf(shiftPeriod('년간', mon, 1))).toBe('2027-12-07')
  })

  it('summarises categories by resolved key', () => {
    const stale = 'custom:deadbeef-0000-4000-8000-000000000000'
    const txs = [
      makeTx({ occurredOn: '2026-12-01', category: '식비', amount: 6000 }),
      makeTx({ occurredOn: '2026-12-02', category: '기타', amount: 1000, type: '고정 지출' }),
      makeTx({ occurredOn: '2026-12-03', category: stale, amount: 1000 }),
      makeTx({ occurredOn: '2026-12-03', category: customKey(cafe.id), amount: 2000 }),
      makeTx({ occurredOn: '2026-12-03', category: '월급', amount: 99999, type: '수입' }),
      makeTx({ occurredOn: '2027-01-01', category: '식비', amount: 99999 }),
      makeTx({ occurredOn: '2026-12-04', category: '식비', amount: 99999, deleted: true }),
    ]
    const range = periodRange('월간', mon, 1)
    const expense = categorySummaries(txs, range, false, resolve)
    expect(expense.map((s) => [s.category.key, s.amount])).toEqual([
      ['식비', 6000],
      ['기타', 2000],
      [customKey(cafe.id), 2000],
    ])
    expect(expense[0].percentage).toBeCloseTo(0.6)
    const income = categorySummaries(txs, range, true, resolve)
    expect(income).toHaveLength(1)
    expect(income[0].percentage).toBe(1)
    expect(categorySummaries([], range, true, resolve)).toEqual([])
  })

  describe('graphTransactions (group tab scope)', () => {
    const LIVING = 'cccccccc-0000-4000-8000-000000000001'
    const PERSONAL = 'cccccccc-0000-4000-8000-000000000002'
    const GONE = 'cccccccc-0000-4000-8000-000000000003'
    const groups = [
      makeGroup(LIVING, { name: '생활비' }),
      makeGroup(PERSONAL, { name: '개인', sortOrder: 1 }),
      makeGroup(GONE, { name: '삭제됨', deleted: true }),
    ]
    const card = makeSource('dddddddd-0000-4000-8000-000000000001', { groupId: LIVING })
    const check = makeSource('dddddddd-0000-4000-8000-000000000002', { groupId: LIVING.toUpperCase() })
    const mine = makeSource('dddddddd-0000-4000-8000-000000000003', { groupId: PERSONAL })
    const loose = makeSource('dddddddd-0000-4000-8000-000000000004')
    const sources = [card, check, mine, loose]
    const txs = [
      makeTx({ category: '식비', amount: 1000, paymentSourceId: card.id }),
      makeTx({ category: '교통/차량', amount: 200, paymentSourceId: check.id.toUpperCase() }),
      makeTx({ category: '식비', amount: 30, paymentSourceId: mine.id }),
      makeTx({ category: '식비', amount: 4, paymentSourceId: loose.id }),
      makeTx({ category: '교통/차량', amount: 5, paymentSourceId: null }),
      makeTx({ category: '식비', amount: 60000, paymentSourceId: card.id, deleted: true }),
    ]
    const amounts = (list: readonly { amount: number }[]) => list.map((t) => t.amount)

    it('전체: every live transaction (unassigned and group-less sources included)', () => {
      expect(amounts(graphTransactions(txs, sources, groups, ALL_GROUP_KEY))).toEqual([1000, 200, 30, 4, 5])
    })

    it('a group: only its sources, case-insensitive ids, unassigned excluded', () => {
      expect(amounts(graphTransactions(txs, sources, groups, LIVING))).toEqual([1000, 200])
      expect(amounts(graphTransactions(txs, sources, groups, LIVING.toUpperCase()))).toEqual([1000, 200])
      expect(amounts(graphTransactions(txs, sources, groups, PERSONAL))).toEqual([30])
    })

    it('a deleted or unknown group falls back to 전체', () => {
      expect(amounts(graphTransactions(txs, sources, groups, GONE))).toEqual([1000, 200, 30, 4, 5])
      expect(amounts(graphTransactions(txs, sources, groups, 'nope'))).toEqual([1000, 200, 30, 4, 5])
    })

    it('matches the main screen group scope with no chips hidden', () => {
      for (const key of [ALL_GROUP_KEY, LIVING, PERSONAL, GONE]) {
        expect(graphTransactions(txs, sources, groups, key)).toEqual(applyTabScope(txs, [], sources, groups, key))
      }
    })

    it('ignores the payment-source chip filter', () => {
      // The main screen hides `card`; the graph still counts it.
      expect(amounts(applyTabScope(txs, [card.id], sources, groups, LIVING))).toEqual([200])
      expect(amounts(graphTransactions(txs, sources, groups, LIVING))).toEqual([1000, 200])
    })

    it('feeds categorySummaries per group', () => {
      const range = periodRange('월간', mon, 1)
      const all = categorySummaries(graphTransactions(txs, sources, groups, ALL_GROUP_KEY), range, false, resolve)
      expect(all.map((s) => [s.category.key, s.amount])).toEqual([
        ['식비', 1034],
        ['교통/차량', 205],
      ])
      const living = categorySummaries(graphTransactions(txs, sources, groups, LIVING), range, false, resolve)
      expect(living.map((s) => [s.category.key, s.amount])).toEqual([
        ['식비', 1000],
        ['교통/차량', 200],
      ])
      const personal = categorySummaries(graphTransactions(txs, sources, groups, PERSONAL), range, false, resolve)
      expect(personal.map((s) => [s.category.key, s.amount, s.percentage])).toEqual([['식비', 30, 1]])
    })
  })

  it('formats percentages truncated', () => {
    expect(percentText(0.6)).toBe('60%')
    expect(percentText(0.579)).toBe('57%')
    expect(percentText(1)).toBe('100%')
  })
})

describe('SearchSheet.logic', () => {
  const txs = [
    makeTx({ occurredOn: '2026-12-01', memo: '점심 김밥', amount: 4000, paymentSourceId: dad.id }),
    makeTx({ occurredOn: '2026-12-05', memo: '', category: customKey(cafe.id), amount: 5500 }),
    makeTx({ occurredOn: '2026-11-20', memo: 'Coffee', category: '식비', amount: 12000, paymentSourceId: 'ffffffff-0000-4000-8000-00000000dead' }),
    makeTx({ occurredOn: '2026-12-06', memo: '월급날', category: '월급', type: '수입', amount: 3000000 }),
    makeTx({ occurredOn: '2026-12-02', memo: '점심', deleted: true }),
  ]
  const run = (over: Partial<typeof EMPTY_CRITERIA>) =>
    searchTransactions(txs, { ...EMPTY_CRITERIA, ...over }, resolve, [dad]).map((t) => t.occurredOn)

  it('returns everything live, newest first, without conditions', () => {
    expect(run({})).toEqual(['2026-12-06', '2026-12-05', '2026-12-01', '2026-11-20'])
  })

  it('matches memo or category name case-insensitively', () => {
    expect(run({ query: '점심' })).toEqual(['2026-12-01'])
    expect(run({ query: 'coffee' })).toEqual(['2026-11-20'])
    expect(run({ query: '카페' })).toEqual(['2026-12-05'])
    expect(run({ query: '  ' })).toHaveLength(4)
  })

  it('filters by date range and amounts', () => {
    expect(run({ range: { startKey: '2026-12-01', endKey: '2026-12-05' } })).toEqual(['2026-12-05', '2026-12-01'])
    expect(run({ min: 5000, max: 20000 })).toEqual(['2026-12-05', '2026-11-20'])
    expect(run({ min: 4000, max: 4000 })).toEqual(['2026-12-01'])
  })

  it('filters by resolved category and payment source key', () => {
    expect(run({ categoryKeys: ['식비'] })).toEqual(['2026-12-01', '2026-11-20'])
    expect(run({ categoryKeys: [customKey(cafe.id), '월급'] })).toEqual(['2026-12-06', '2026-12-05'])
    expect(run({ sourceKeys: [dad.id] })).toEqual(['2026-12-01'])
    // Missing (deleted) payment source counts as unassigned.
    expect(run({ sourceKeys: ['unassigned'] })).toEqual(['2026-12-06', '2026-12-05', '2026-11-20'])
  })

  it('lists built-in then custom categories', () => {
    const keys = searchCategories(defs, 'System').map((c) => c.key)
    expect(keys.slice(0, 10)).toContain('월급')
    expect(keys).toHaveLength(12)
    expect(keys.slice(10)).toEqual([customKey(bonusLike.id), customKey(cafe.id)]) // sortOrder tie → name order
  })
})

function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
