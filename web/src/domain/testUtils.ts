import type { GroupBudget, PaymentGroup, PaymentSource, Transaction } from './types'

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

/** Test helper: a live payment source (분류) without a group. */
export function makeSource(id: string, over: Partial<PaymentSource> = {}): PaymentSource {
  return { id, name: id.slice(0, 1), colorHex: '#FF6B6B', sortOrder: 0, groupId: null, deleted: false, clientUpdatedMs: 1, ...over }
}

/** Test helper: a live group. */
export function makeGroup(id: string, over: Partial<PaymentGroup> = {}): PaymentGroup {
  return { id, name: id.slice(0, 1), colorHex: '#2E86DE', sortOrder: 0, defaultBudget: 0, deleted: false, clientUpdatedMs: 1, ...over }
}

/** Test helper: a group's month budget row. */
export function makeGroupBudget(groupId: string, yearMonth: string, budget: number | null, over: Partial<GroupBudget> = {}): GroupBudget {
  return { groupId, yearMonth, budget, deleted: false, clientUpdatedMs: 1, ...over }
}
