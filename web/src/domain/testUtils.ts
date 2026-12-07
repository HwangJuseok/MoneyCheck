import type { Transaction } from './types'

let counter = 0

/** Test helper: builds a transaction with sensible defaults. */
export function makeTx(over: Partial<Transaction> = {}): Transaction {
  counter += 1
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    householdId: 'h',
    occurredOn: '2026-12-01',
    type: '지출',
    amount: 1000,
    category: '식비',
    memo: '',
    paymentSourceId: null,
    isRecurring: false,
    isAppliedRecurring: false,
    recurringSeriesId: null,
    deleted: false,
    clientUpdatedMs: 0,
    ...over,
  }
}
