// Pure helpers for the transaction form (iOS TransactionFormView save / type-change rules).

import type { ResolvedCategory, Transaction, TransactionType } from '../domain'
import type { TransactionDraft, TransactionPatch } from '../data/store'

export interface FormValues {
  type: TransactionType
  amount: number
  /** Stored category key ('식비' or 'custom:<uuid>'); may be a key that no longer resolves. */
  category: string
  memo: string
  paymentSourceId: string | null
  isRecurring: boolean
}

/**
 * Theme-aware type color for FILLS (segment selection, save button, calculator icon). The CSS variables are written
 * from domain transactionTypeColor.
 */
export function typeColor(type: TransactionType): string {
  return type === '수입' ? 'var(--income)' : type === '고정 지출' ? 'var(--fixed)' : 'var(--expense)'
}

/** Type color for TEXT (the amount): the text-safe -ink variant (styles/tokens.css). */
export function typeInkColor(type: TransactionType): string {
  return type === '수입' ? 'var(--income-ink)' : type === '고정 지출' ? 'var(--fixed-ink)' : 'var(--expense-ink)'
}

export const AMOUNT_ERROR = '금액은 0원보다 커야 합니다.'
export const DATES_ERROR = '추가할 날짜를 하나 이상 선택해 주세요.'

/**
 * Category after a type change: keeps the current key when it (or what it resolves to, e.g. '기타' for a
 * deleted custom category) is selectable for the new type, otherwise the first available category.
 */
export function categoryForType(
  currentKey: string,
  available: readonly ResolvedCategory[],
  resolve: (key: string) => ResolvedCategory,
): string {
  const keys = available.map((c) => c.key)
  if (keys.includes(currentKey) || keys.includes(resolve(currentKey).key)) return currentKey
  return keys[0] ?? '기타'
}

/** Adds or removes a 'yyyy-MM-dd' key; the result is sorted and unique. */
export function toggleDateKey(keys: readonly string[], key: string): string[] {
  const set = new Set(keys)
  if (set.has(key)) set.delete(key)
  else set.add(key)
  return [...set].sort()
}

/** Validation message for a save attempt, or null when the values can be saved. */
export function validateForm(values: Pick<FormValues, 'amount'>, multiDate: boolean, dateKeys: readonly string[]): string | null {
  if (!(values.amount > 0)) return AMOUNT_ERROR
  if (multiDate && dateKeys.length === 0) return DATES_ERROR
  return null
}

/** One draft per (unique, sorted) date — iOS addTransactions for "여러 날짜 한 번에 추가". */
export function buildDrafts(values: FormValues, dateKeys: readonly string[]): TransactionDraft[] {
  return [...new Set(dateKeys)].sort().map((occurredOn) => ({
    occurredOn,
    type: values.type,
    amount: values.amount,
    category: values.category,
    memo: values.memo,
    paymentSourceId: values.paymentSourceId,
    isRecurring: values.isRecurring,
  }))
}

/**
 * Patch for editing `current` (iOS saveTransaction edit branch). Turning repeat off clears
 * isAppliedRecurring; turning it on makes the row a fresh template (store setRecurring rule).
 */
export function editPatch(current: Transaction, values: FormValues, dateKey: string): TransactionPatch {
  const patch: TransactionPatch = {
    occurredOn: dateKey,
    type: values.type,
    amount: values.amount,
    category: values.category,
    memo: values.memo,
    paymentSourceId: values.paymentSourceId,
    isRecurring: values.isRecurring,
  }
  if (!values.isRecurring || !current.isRecurring) patch.isAppliedRecurring = false
  return patch
}
