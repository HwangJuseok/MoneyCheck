import { describe, expect, it } from 'vitest'
import { makeTx } from './testUtils'
import {
  monthlyConfigFromRow,
  monthlyConfigToRow,
  paymentSourceFromRow,
  transactionFromRow,
  transactionToRow,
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
