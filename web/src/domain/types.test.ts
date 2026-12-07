import { describe, expect, it } from 'vitest'
import { makeTx } from './testUtils'
import {
  groupBudgetFromRow,
  groupBudgetToRow,
  householdSettingFromRow,
  householdSettingToRow,
  monthlyConfigFromRow,
  monthlyConfigToRow,
  paymentGroupFromRow,
  paymentGroupToRow,
  paymentSourceFromRow,
  paymentSourceToRow,
  transactionFromRow,
  transactionToRow,
  type PaymentGroup,
  type PaymentSource,
} from './types'

describe('row mappers', () => {
  it('transaction round trip with snake_case columns', () => {
    const tx = makeTx({ paymentSourceId: 'abc', recurringSeriesId: 'def', isRecurring: true, clientUpdatedMs: 123 })
    const row = transactionToRow(tx)
    expect(Object.keys(row).sort()).toEqual(
      [
        'household_id', 'id', 'occurred_on', 'type', 'amount', 'category', 'memo', 'payment_source_id',
        'is_recurring', 'is_applied_recurring', 'recurring_series_id', 'deleted', 'client_updated_ms',
      ].sort(),
    )
    expect(transactionFromRow({ ...row, created_at: 'x', updated_at: 'y' })).toEqual(tx)
  })

  it('normalizes server values', () => {
    const tx = transactionFromRow({
      id: 'ABC',
      household_id: 'H',
      occurred_on: '2026-12-07',
      type: '수입',
      amount: '1500.50',
      category: '월급',
      memo: '',
      payment_source_id: null,
      is_recurring: false,
      is_applied_recurring: false,
      recurring_series_id: 'DEF',
      deleted: false,
      client_updated_ms: '1700000000000',
    })
    expect(tx).toMatchObject({ id: 'abc', householdId: 'h', amount: 1500.5, recurringSeriesId: 'def', clientUpdatedMs: 1_700_000_000_000 })
    expect(paymentSourceFromRow({ id: 'P', name: '현금', color_hex: '#FECA57', sort_order: 3 })).toMatchObject({ id: 'p', sortOrder: 3, deleted: false })
  })

  it('monthly config', () => {
    const cfg = { yearMonth: '2026-12', salaryDay: 25, budget: 1_000_000, deleted: false, clientUpdatedMs: 5 }
    const row = monthlyConfigToRow(cfg, 'H')
    expect(row).toEqual({ household_id: 'h', year_month: '2026-12', salary_day: 25, budget: 1_000_000, deleted: false, client_updated_ms: 5 })
    expect(monthlyConfigFromRow(row)).toEqual(cfg)
  })
})

describe('group rows (GROUPS_PLAN §3)', () => {
  it('payment source always sends group_id and reads it lowercased', () => {
    const base: PaymentSource = { id: 'P', name: '현금', colorHex: '#FECA57', sortOrder: 1, deleted: false, clientUpdatedMs: 2 }
    // No groupId at all (old literal) → group_id null, still present.
    const row = paymentSourceToRow(base, 'H')
    expect(row).toEqual({ household_id: 'h', id: 'p', name: '현금', color_hex: '#FECA57', sort_order: 1, group_id: null, deleted: false, client_updated_ms: 2 })
    expect(paymentSourceToRow({ ...base, groupId: 'GGG' }, 'h').group_id).toBe('ggg')
    expect(paymentSourceFromRow({ ...row, group_id: 'ABC' }).groupId).toBe('abc')
    // Rows from before the migration have no group_id column.
    expect(paymentSourceFromRow({ id: 'p', name: 'x', color_hex: '#000000', sort_order: 0 }).groupId).toBeNull()
  })

  it('payment group round trip', () => {
    const group: PaymentGroup = { id: 'g1', name: '주석', colorHex: '#10B981', sortOrder: 2, defaultBudget: 500_000, deleted: false, clientUpdatedMs: 9 }
    const row = paymentGroupToRow(group, 'H')
    expect(row).toEqual({
      household_id: 'h',
      id: 'g1',
      name: '주석',
      color_hex: '#10B981',
      sort_order: 2,
      default_budget: 500_000,
      deleted: false,
      client_updated_ms: 9,
    })
    expect(paymentGroupFromRow({ ...row, created_at: 'x' })).toEqual(group)
    expect(paymentGroupFromRow({ id: 'G', name: 'n', color_hex: '#FFFFFF', default_budget: '1234.5' })).toMatchObject({ id: 'g', defaultBudget: 1234.5, sortOrder: 0 })
  })

  it('group budget keeps null budgets', () => {
    const row = groupBudgetToRow({ groupId: 'G1', yearMonth: '2026-12', budget: null, deleted: false, clientUpdatedMs: 3 }, 'H')
    expect(row).toEqual({ household_id: 'h', group_id: 'g1', year_month: '2026-12', budget: null, deleted: false, client_updated_ms: 3 })
    expect(groupBudgetFromRow(row)).toEqual({ groupId: 'g1', yearMonth: '2026-12', budget: null, deleted: false, clientUpdatedMs: 3 })
    expect(groupBudgetFromRow({ ...row, budget: '300000' }).budget).toBe(300_000)
    expect(groupBudgetFromRow({ ...row, budget: 0 }).budget).toBe(0)
    expect(groupBudgetToRow({ groupId: 'g1', yearMonth: '2026-12', budget: 10, deleted: false, clientUpdatedMs: 3 }, 'h').budget).toBe(10)
  })

  it('household setting round trip', () => {
    const setting = { key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 4 }
    const row = householdSettingToRow(setting, 'H')
    expect(row).toEqual({ household_id: 'h', key: 'budget_period_basis', value: 'calendar', deleted: false, client_updated_ms: 4 })
    expect(householdSettingFromRow(row)).toEqual(setting)
  })
})
