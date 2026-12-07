// Pure helpers for combining local and remote rows.

import type { CategoryDef, MonthlyConfig, PaymentSource, SavingsAccount, Transaction } from '../domain'
import type { DataSnapshot } from './repo'

export type ListKey = keyof DataSnapshot

export type ItemOf<K extends ListKey> = DataSnapshot[K][number]

export const KEY_OF: { [K in ListKey]: (item: ItemOf<K>) => string } = {
  transactions: (t: Transaction) => t.id.toLowerCase(),
  categories: (c: CategoryDef) => c.id.toLowerCase(),
  paymentSources: (p: PaymentSource) => p.id.toLowerCase(),
  monthlyConfigs: (m: MonthlyConfig) => m.yearMonth,
  savingsAccounts: (s: SavingsAccount) => s.id.toLowerCase(),
}

export const LIST_KEYS: readonly ListKey[] = [
  'transactions',
  'categories',
  'paymentSources',
  'monthlyConfigs',
  'savingsAccounts',
]

/**
 * Last-writer-wins merge: an incoming row replaces the local one when its clientUpdatedMs is >= the
 * local one (ties go to the server copy). Unknown rows are appended. Returns `list` itself when nothing changed.
 */
export function mergeLww<T extends { clientUpdatedMs: number }>(
  list: readonly T[],
  incoming: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  if (incoming.length === 0) return list as T[]
  const index = new Map<string, number>()
  list.forEach((item, i) => index.set(keyOf(item), i))
  let result: T[] | null = null
  for (const item of incoming) {
    const key = keyOf(item)
    const i = index.get(key)
    result ??= [...list]
    if (i === undefined) {
      index.set(key, result.length)
      result.push(item)
    } else if (item.clientUpdatedMs >= result[i].clientUpdatedMs) {
      result[i] = item
    }
  }
  return result ?? (list as T[])
}

/** Replaces (or appends) rows by key without comparing timestamps (local edits). */
export function replaceByKey<T>(list: readonly T[], items: readonly T[], keyOf: (item: T) => string): T[] {
  if (items.length === 0) return list as T[]
  const byKey = new Map(items.map((item) => [keyOf(item), item]))
  const result = list.map((item) => {
    const key = keyOf(item)
    const next = byKey.get(key)
    if (next !== undefined) byKey.delete(key)
    return next ?? item
  })
  return [...result, ...byKey.values()]
}

/** LWW-merges every list of `incoming` into `local`. */
export function mergeSnapshot(local: DataSnapshot, incoming: Partial<DataSnapshot>): DataSnapshot {
  return {
    transactions: mergeLww(local.transactions, incoming.transactions ?? [], KEY_OF.transactions),
    categories: mergeLww(local.categories, incoming.categories ?? [], KEY_OF.categories),
    paymentSources: mergeLww(local.paymentSources, incoming.paymentSources ?? [], KEY_OF.paymentSources),
    monthlyConfigs: mergeLww(local.monthlyConfigs, incoming.monthlyConfigs ?? [], KEY_OF.monthlyConfigs),
    savingsAccounts: mergeLww(local.savingsAccounts, incoming.savingsAccounts ?? [], KEY_OF.savingsAccounts),
  }
}
