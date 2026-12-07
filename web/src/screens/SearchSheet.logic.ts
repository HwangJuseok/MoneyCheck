// Search filtering (iOS SearchView.performSearch) + payment-source condition (contract §4).

import {
  BUILT_IN_CATEGORIES,
  liveSourceIds,
  paymentSourceKey,
  resolveBuiltIn,
  resolveCustom,
  sortedCustomCategories,
  type AppTheme,
  type CategoryDef,
  type PaymentSource,
  type ResolvedCategory,
  type Transaction,
} from '../domain'

export interface SearchCriteria {
  /** Matches memo or resolved category name, case-insensitive. Empty = any. */
  query: string
  /** Inclusive 'yyyy-MM-dd' range, or null for 전체 기간. */
  range: { startKey: string; endKey: string } | null
  min: number | null
  max: number | null
  /** Resolved category keys; empty = any. */
  categoryKeys: readonly string[]
  /** Payment-source filter keys (lowercase uuid or 'unassigned'); empty = any. */
  sourceKeys: readonly string[]
}

export const EMPTY_CRITERIA: SearchCriteria = {
  query: '',
  range: null,
  min: null,
  max: null,
  categoryKeys: [],
  sourceKeys: [],
}

/** Matching live transactions, newest date first. */
export function searchTransactions(
  transactions: readonly Transaction[],
  criteria: SearchCriteria,
  resolve: (key: string) => ResolvedCategory,
  sources: readonly PaymentSource[],
): Transaction[] {
  const query = criteria.query.trim().toLowerCase()
  const categoryKeys = new Set(criteria.categoryKeys)
  const sourceKeys = new Set(criteria.sourceKeys)
  const ids = liveSourceIds(sources)
  return transactions
    .filter((tx) => {
      if (tx.deleted) return false
      const category = resolve(tx.category)
      if (query && !tx.memo.toLowerCase().includes(query) && !category.name.toLowerCase().includes(query)) return false
      if (criteria.range && (tx.occurredOn < criteria.range.startKey || tx.occurredOn > criteria.range.endKey)) return false
      if (categoryKeys.size > 0 && !categoryKeys.has(category.key)) return false
      if (sourceKeys.size > 0 && !sourceKeys.has(paymentSourceKey(tx, ids))) return false
      if (criteria.min != null && tx.amount < criteria.min) return false
      if (criteria.max != null && tx.amount > criteria.max) return false
      return true
    })
    .sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : a.occurredOn > b.occurredOn ? -1 : 0))
}

/** Category chips: every built-in, then every custom category (both kinds) — iOS searchCategories. */
export function searchCategories(customDefs: readonly CategoryDef[], theme: AppTheme): ResolvedCategory[] {
  return [
    ...BUILT_IN_CATEGORIES.map((c) => resolveBuiltIn(c, theme)),
    ...sortedCustomCategories(customDefs).map((d) => resolveCustom(d, theme)),
  ]
}
