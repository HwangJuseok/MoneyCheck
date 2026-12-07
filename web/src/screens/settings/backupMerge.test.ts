import { describe, expect, it } from 'vitest'
import {
  fromBackupJson,
  toBackupJson,
  type BackupData,
  type CategoryDef,
  type PaymentSource,
  type SavingsAccount,
} from '../../domain'
import { makeTx } from '../../domain/testUtils'
import { mergeResultMessage, planBackupMerge, restoredCategoryKey, type MergeLocal } from './backupMerge'

const NOW = 1_900_000_000_000
const HID = '00000000-0000-4000-8000-00000000aaaa'
const OPTS = { householdId: HID, nowMs: NOW }

const CAT_A = 'aaaaaaaa-0000-4000-8000-000000000001'
const CAT_B = 'bbbbbbbb-0000-4000-8000-000000000001'
const SRC_A = 'aaaaaaaa-0000-4000-8000-0000000000a1'
const SRC_B = 'bbbbbbbb-0000-4000-8000-0000000000b1'

function cat(over: Partial<CategoryDef>): CategoryDef {
  return {
    id: CAT_A,
    name: '카페',
    iconName: 'cup.and.saucer.fill',
    kind: '지출',
    colorHex: '#A55EEA',
    sortOrder: 0,
    deleted: false,
    clientUpdatedMs: 1,
    ...over,
  }
}

function src(over: Partial<PaymentSource>): PaymentSource {
  return { id: SRC_A, name: '내카드', colorHex: '#2E86DE', sortOrder: 0, deleted: false, clientUpdatedMs: 1, ...over }
}

function saving(over: Partial<SavingsAccount>): SavingsAccount {
  return { id: 'cccccccc-0000-4000-8000-000000000001', name: '청년적금', kind: '적금', amount: 100, deleted: false, clientUpdatedMs: 1, ...over }
}

function emptyLocal(over: Partial<MergeLocal> = {}): MergeLocal {
  return { transactions: [], categories: [], paymentSources: [], monthlyConfigs: [], savingsAccounts: [], ...over }
}

function backup(over: Partial<BackupData> = {}): BackupData {
  return {
    transactions: [],
    categories: [],
    paymentSources: [],
    savingsAccounts: [],
    monthlyConfigs: null,
    settings: null,
    ...over,
  }
}

describe('restoredCategoryKey', () => {
  it('keeps built-ins, lowercases / remaps custom keys and maps unknown values to 기타', () => {
    const remap = new Map([[CAT_B, CAT_A]])
    expect(restoredCategoryKey('식비', remap)).toBe('식비')
    expect(restoredCategoryKey(`custom:${CAT_B.toUpperCase()}`, remap)).toBe(`custom:${CAT_A}`)
    expect(restoredCategoryKey('custom:ABCDEF', remap)).toBe('custom:abcdef')
    expect(restoredCategoryKey('없는카테고리', remap)).toBe('기타')
  })
})

describe('planBackupMerge', () => {
  it('inserts everything into an empty household with the household id and new stamps', () => {
    const tx = makeTx({ id: 'dddddddd-0000-4000-8000-000000000001', householdId: '', category: `custom:${CAT_A}`, paymentSourceId: SRC_A })
    const plan = planBackupMerge(
      emptyLocal(),
      backup({
        transactions: [tx],
        categories: [cat({ sortOrder: 0 })],
        paymentSources: [src({ sortOrder: 5 })],
        savingsAccounts: [saving({})],
        monthlyConfigs: [{ yearMonth: '2026-12', salaryDay: 10, budget: 500_000, deleted: false, clientUpdatedMs: 1 }],
      }),
      OPTS,
    )
    expect(plan.transactions).toHaveLength(1)
    expect(plan.transactions[0]).toMatchObject({ householdId: HID, category: `custom:${CAT_A}`, paymentSourceId: SRC_A, clientUpdatedMs: NOW })
    expect(plan.categories).toEqual([cat({ sortOrder: 0, clientUpdatedMs: NOW })])
    // New payment sources go to the end of the local order.
    expect(plan.paymentSources).toEqual([src({ sortOrder: 0, clientUpdatedMs: NOW })])
    expect(plan.savingsAccounts).toHaveLength(1)
    expect(plan.monthlyConfigs).toEqual([{ yearMonth: '2026-12', salaryDay: 10, budget: 500_000, deleted: false, clientUpdatedMs: NOW }])
    expect(plan.summary).toMatchObject({ transactions: 1, newTransactions: 1, updatedTransactions: 0, categories: 1, paymentSources: 1 })
  })

  it('reuses a local payment source with the same name and remaps transactions to it', () => {
    const local = emptyLocal({ paymentSources: [src({ id: SRC_A, name: '아빠카드', sortOrder: 3 })] })
    const tx = makeTx({ id: 'dddddddd-0000-4000-8000-000000000002', paymentSourceId: SRC_B })
    const plan = planBackupMerge(
      local,
      backup({ transactions: [tx], paymentSources: [src({ id: SRC_B, name: ' 아빠카드 ', colorHex: '#FF6B6B' }), src({ id: 'eeeeeeee-0000-4000-8000-000000000001', name: '현금' })] }),
      OPTS,
    )
    expect(plan.summary.reusedPaymentSources).toBe(1)
    expect(plan.paymentSources.map((p) => [p.name, p.sortOrder])).toEqual([['현금', 4]])
    expect(plan.transactions[0].paymentSourceId).toBe(SRC_A)
  })

  it('updates a payment source with the same id (name / color / order)', () => {
    const local = emptyLocal({ paymentSources: [src({ name: '옛이름' })] })
    const plan = planBackupMerge(local, backup({ paymentSources: [src({ name: '새이름', colorHex: '#10B981', sortOrder: 2 })] }), OPTS)
    expect(plan.paymentSources).toEqual([src({ name: '새이름', colorHex: '#10B981', sortOrder: 2, clientUpdatedMs: NOW })])
    expect(plan.summary.reusedPaymentSources).toBe(0)
  })

  it('skips categories with the same name + kind and remaps their keys', () => {
    const local = emptyLocal({ categories: [cat({ id: CAT_A, sortOrder: 7 })] })
    const tx = makeTx({ id: 'dddddddd-0000-4000-8000-000000000003', category: `custom:${CAT_B}` })
    const plan = planBackupMerge(
      local,
      backup({
        transactions: [tx],
        categories: [cat({ id: CAT_B }), cat({ id: 'ffffffff-0000-4000-8000-000000000001', name: '카페', kind: '수입' })],
      }),
      OPTS,
    )
    expect(plan.summary.skippedCategories).toBe(1)
    // Same name but different kind is a new category, placed after the local ones.
    expect(plan.categories.map((c) => [c.name, c.kind, c.sortOrder])).toEqual([['카페', '수입', 8]])
    expect(plan.transactions[0].category).toBe(`custom:${CAT_A}`)
  })

  it('updates a category with the same id and a different name, keeping its color when the backup has none', () => {
    const local = emptyLocal({ categories: [cat({ name: '커피', colorHex: '#FF6B6B', sortOrder: 2 })] })
    const plan = planBackupMerge(local, backup({ categories: [cat({ name: '카페', colorHex: null, iconName: 'gift.fill' })] }), OPTS)
    expect(plan.categories).toEqual([cat({ name: '카페', colorHex: '#FF6B6B', iconName: 'gift.fill', sortOrder: 2, clientUpdatedMs: NOW })])
  })

  it('does not insert duplicate categories that appear twice in one backup', () => {
    const plan = planBackupMerge(emptyLocal(), backup({ categories: [cat({ id: CAT_A }), cat({ id: CAT_B })] }), OPTS)
    expect(plan.categories).toHaveLength(1)
    expect(plan.summary.skippedCategories).toBe(1)
  })

  it('skips savings accounts with the same name + kind and inserts the rest', () => {
    const local = emptyLocal({ savingsAccounts: [saving({})] })
    const plan = planBackupMerge(
      local,
      backup({ savingsAccounts: [saving({ id: 'cccccccc-0000-4000-8000-000000000002', amount: 999 }), saving({ id: 'cccccccc-0000-4000-8000-000000000003', name: '비상금통장', kind: '비상금' })] }),
      OPTS,
    )
    expect(plan.summary.skippedSavingsAccounts).toBe(1)
    expect(plan.savingsAccounts.map((s) => s.name)).toEqual(['비상금통장'])
  })

  it('upserts transactions by id and leaves identical ones alone', () => {
    const same = makeTx({ id: 'dddddddd-0000-4000-8000-000000000010', householdId: HID, memo: '같음' })
    const changed = makeTx({ id: 'dddddddd-0000-4000-8000-000000000011', householdId: HID, amount: 1000 })
    const other = makeTx({ id: 'dddddddd-0000-4000-8000-000000000012', householdId: HID })
    const local = emptyLocal({ transactions: [same, changed, other] })
    const plan = planBackupMerge(
      local,
      backup({ transactions: [{ ...same, householdId: '' }, { ...changed, householdId: '', amount: 2500, id: changed.id.toUpperCase() }] }),
      OPTS,
    )
    expect(plan.summary).toMatchObject({ transactions: 1, newTransactions: 0, updatedTransactions: 1, unchangedTransactions: 1 })
    expect(plan.transactions).toEqual([{ ...changed, amount: 2500, clientUpdatedMs: NOW }])
    expect(mergeResultMessage(plan.summary)).toBe('1건을 가져왔어요 (이미 있던 1건은 그대로예요)')
  })

  it('never revives a locally deleted transaction and reports it', () => {
    const gone = makeTx({ id: 'dddddddd-0000-4000-8000-000000000020', householdId: HID, deleted: true })
    const fresh = makeTx({ id: 'dddddddd-0000-4000-8000-000000000021', householdId: HID })
    const plan = planBackupMerge(
      emptyLocal({ transactions: [gone] }),
      backup({ transactions: [{ ...gone, id: gone.id.toUpperCase(), deleted: false, memo: '바뀜' }, fresh] }),
      OPTS,
    )
    expect(plan.transactions.map((t) => t.id)).toEqual([fresh.id])
    expect(plan.summary).toMatchObject({ transactions: 1, newTransactions: 1, updatedTransactions: 0, skippedDeletedTransactions: 1 })
    expect(mergeResultMessage(plan.summary)).toBe('1건을 가져왔어요. 삭제된 내역 1건은 건너뛰었어요')
  })

  it('never revives locally deleted categories, payment sources, savings accounts or monthly configs', () => {
    const local = emptyLocal({
      categories: [cat({ deleted: true })],
      paymentSources: [src({ deleted: true }), src({ id: SRC_B, name: '아빠카드' })],
      savingsAccounts: [saving({ deleted: true })],
      monthlyConfigs: [{ yearMonth: '2026-12', salaryDay: 25, budget: 1, deleted: true, clientUpdatedMs: 1 }],
    })
    const tx = makeTx({ id: 'dddddddd-0000-4000-8000-000000000022', paymentSourceId: SRC_A })
    const plan = planBackupMerge(
      local,
      backup({
        transactions: [tx],
        categories: [cat({ name: '새카페' })],
        // Same id as a deleted local source, same name as a live one: not revived, transactions follow the live one.
        paymentSources: [src({ name: '아빠카드' })],
        savingsAccounts: [saving({ name: '다른이름' })],
        monthlyConfigs: [{ yearMonth: '2026-12', salaryDay: 10, budget: 5, deleted: false, clientUpdatedMs: 1 }],
      }),
      OPTS,
    )
    expect(plan.categories).toEqual([])
    expect(plan.paymentSources).toEqual([])
    expect(plan.savingsAccounts).toEqual([])
    expect(plan.monthlyConfigs).toEqual([])
    expect(plan.summary.skippedDeletedOther).toBe(4)
    expect(plan.summary.skippedDeletedTransactions).toBe(0)
    expect(plan.transactions[0].paymentSourceId).toBe(SRC_B)
    expect(plan.transactions.every((t) => !t.deleted)).toBe(true)
  })

  it('updates a savings account with the same id even when the name is unchanged', () => {
    const local = emptyLocal({ savingsAccounts: [saving({ amount: 100 })] })
    const plan = planBackupMerge(local, backup({ savingsAccounts: [saving({ amount: 250 })] }), OPTS)
    expect(plan.savingsAccounts).toEqual([saving({ amount: 250, clientUpdatedMs: NOW })])
    expect(plan.summary.skippedSavingsAccounts).toBe(0)
  })

  it('updates a savings account with the same id and a new name instead of inserting a copy', () => {
    const local = emptyLocal({ savingsAccounts: [saving({ name: '옛적금' })] })
    const plan = planBackupMerge(local, backup({ savingsAccounts: [saving({ name: '새적금', kind: '예금' })] }), OPTS)
    expect(plan.savingsAccounts).toEqual([saving({ name: '새적금', kind: '예금', clientUpdatedMs: NOW })])
  })

  it('never turns an applied recurring row back into a template and keeps its series id', () => {
    const series = '99999999-0000-4000-8000-000000000001'
    const applied = makeTx({ id: 'dddddddd-0000-4000-8000-000000000030', householdId: HID, isRecurring: true, isAppliedRecurring: true, recurringSeriesId: series })
    const fromOldBackup = { ...applied, isAppliedRecurring: false, recurringSeriesId: null, memo: '메모 변경' }
    const plan = planBackupMerge(emptyLocal({ transactions: [applied] }), backup({ transactions: [fromOldBackup] }), OPTS)
    expect(plan.transactions[0]).toMatchObject({ isAppliedRecurring: true, recurringSeriesId: series, memo: '메모 변경' })
  })

  it('upserts monthly configs that differ and keeps months missing from the backup', () => {
    const local = emptyLocal({
      monthlyConfigs: [
        { yearMonth: '2026-11', salaryDay: 25, budget: 1_000_000, deleted: false, clientUpdatedMs: 1 },
        { yearMonth: '2026-12', salaryDay: 25, budget: 1_000_000, deleted: false, clientUpdatedMs: 1 },
      ],
    })
    const plan = planBackupMerge(
      local,
      backup({
        monthlyConfigs: [
          { yearMonth: '2026-11', salaryDay: 25, budget: 1_000_000, deleted: false, clientUpdatedMs: 5 },
          { yearMonth: '2026-12', salaryDay: 10, budget: 800_000, deleted: false, clientUpdatedMs: 5 },
        ],
      }),
      OPTS,
    )
    expect(plan.monthlyConfigs).toEqual([{ yearMonth: '2026-12', salaryDay: 10, budget: 800_000, deleted: false, clientUpdatedMs: NOW }])
  })

  it('round-trips an exported backup into the same household with no changes', () => {
    const local: MergeLocal = {
      transactions: [
        makeTx({ id: 'dddddddd-0000-4000-8000-000000000040', householdId: HID, category: `custom:${CAT_A}`, paymentSourceId: SRC_A, occurredOn: '2026-12-03' }),
        makeTx({ id: 'dddddddd-0000-4000-8000-000000000041', householdId: HID, type: '수입', category: '월급', occurredOn: '2026-12-25', isRecurring: true }),
      ],
      categories: [cat({})],
      paymentSources: [src({})],
      monthlyConfigs: [{ yearMonth: '2026-12', salaryDay: 25, budget: 700_000, deleted: false, clientUpdatedMs: 1 }],
      savingsAccounts: [saving({})],
    }
    const parsed = fromBackupJson(toBackupJson({ ...local, settings: null }), { householdId: HID, nowMs: NOW })
    const plan = planBackupMerge(local, parsed, OPTS)
    expect(plan.transactions).toEqual([])
    expect(plan.categories).toEqual([])
    expect(plan.paymentSources).toEqual([])
    expect(plan.savingsAccounts).toEqual([])
    expect(plan.monthlyConfigs).toEqual([])
    expect(plan.summary.unchangedTransactions).toBe(2)
    expect(plan.summary.skippedCategories).toBe(1)
    expect(plan.summary.skippedSavingsAccounts).toBe(1)
  })
})
