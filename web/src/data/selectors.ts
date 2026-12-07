// Derived-data hooks. They memoize on store references so components re-render only when inputs change.

import { useMemo } from 'react'
import {
  allChipsHidden,
  applyScope,
  effectiveHiddenKeys,
  filterChipKeys,
  hasUnassignedTransactions,
  resolveCategory,
  sortedPaymentSources,
  type PaymentSource,
  type ResolvedCategory,
  type Transaction,
} from '../domain'
import { useApp } from './appStore'

export function useHiddenKeySet(): Set<string> {
  const hidden = useApp((s) => s.hiddenPaymentSourceKeys)
  return useMemo(() => new Set(hidden), [hidden])
}

/**
 * Hidden keys that actually apply to the current chips (stale keys of deleted sources dropped; no payment
 * sources → empty = everything shown). Use this for display, not the raw stored keys.
 */
export function useEffectiveHiddenKeySet(): Set<string> {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const hidden = useHiddenKeySet()
  return useMemo(() => effectiveHiddenKeys(hidden, transactions, sources), [hidden, transactions, sources])
}

/** Live transactions under the payment-source filter (calendar, dashboard, selected-day list — contract §4). */
export function useScopedTransactions(): Transaction[] {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const hidden = useHiddenKeySet()
  return useMemo(() => applyScope(transactions, hidden, sources), [transactions, hidden, sources])
}

/** All live transactions (list / graph screens use the unfiltered scope). */
export function useAllTransactions(): Transaction[] {
  const transactions = useApp((s) => s.transactions)
  return useMemo(() => transactions.filter((t) => !t.deleted), [transactions])
}

/** Live payment sources in display order. */
export function usePaymentSources(): PaymentSource[] {
  const sources = useApp((s) => s.paymentSources)
  return useMemo(() => sortedPaymentSources(sources), [sources])
}

/** Live payment sources by lowercase id. */
export function usePaymentSourceMap(): Map<string, PaymentSource> {
  const sources = usePaymentSources()
  return useMemo(() => new Map(sources.map((s) => [s.id.toLowerCase(), s])), [sources])
}

export function useChipKeys(): string[] {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  return useMemo(() => filterChipKeys(transactions, sources), [transactions, sources])
}

/** True when every chip is hidden ("전체" off): the calendar, dashboard and selected-day list show nothing. */
export function useAllSourcesHidden(): boolean {
  const hidden = useEffectiveHiddenKeySet()
  const chips = useChipKeys()
  return useMemo(() => allChipsHidden(hidden, chips), [hidden, chips])
}

export function useHasUnassigned(): boolean {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  return useMemo(() => hasUnassignedTransactions(transactions, sources), [transactions, sources])
}

/** Resolves a category key with the current custom categories and theme. */
export function useCategoryResolver(): (key: string) => ResolvedCategory {
  const categories = useApp((s) => s.categories)
  const theme = useApp((s) => s.prefs.theme)
  return useMemo(() => (key: string) => resolveCategory(key, categories, theme), [categories, theme])
}
