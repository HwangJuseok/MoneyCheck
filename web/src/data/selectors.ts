// Derived-data hooks. They memoize on store references so components re-render only when inputs change.

import { useMemo } from 'react'
import {
  allChipsHidden,
  applyTabScope,
  budgetPeriodBasis,
  displayOrderedSources,
  effectiveGroupKey,
  hasUnassignedTransactions,
  monthlyBudgetInfo,
  resolveCategory,
  sortedGroups,
  tabChipKeys,
  tabEffectiveHiddenKeys,
  tabSources,
  totalGroupBudgetFor,
  yearMonth,
  type BudgetPeriodBasis,
  type PaymentGroup,
  type PaymentSource,
  type ResolvedCategory,
  type Transaction,
} from '../domain'
import { useApp } from './appStore'

export function useHiddenKeySet(): Set<string> {
  const hidden = useApp((s) => s.hiddenPaymentSourceKeys)
  return useMemo(() => new Set(hidden), [hidden])
}

/** The group tab shown: "all" or a live group's lowercase id (a deleted / unknown stored group → "all"). */
export function useSelectedGroupKey(): string {
  const selected = useApp((s) => s.selectedGroupKey)
  const groups = useApp((s) => s.paymentGroups)
  return useMemo(() => effectiveGroupKey(selected, groups), [selected, groups])
}

/** Live groups in display order (sortOrder, name). Empty → no tab bar. */
export function usePaymentGroups(): PaymentGroup[] {
  const groups = useApp((s) => s.paymentGroups)
  return useMemo(() => sortedGroups(groups), [groups])
}

/** Sources (분류) of the current tab in display order: all live sources for "all", else that group's. */
export function useTabSources(): PaymentSource[] {
  const sources = useApp((s) => s.paymentSources)
  const groups = useApp((s) => s.paymentGroups)
  const groupKey = useSelectedGroupKey()
  return useMemo(() => tabSources(sources, groups, groupKey), [sources, groups, groupKey])
}

/** Household budget period basis ('salary' default / 'calendar'). */
export function useBudgetBasis(): BudgetPeriodBasis {
  const settings = useApp((s) => s.householdSettings)
  return useMemo(() => budgetPeriodBasis(settings), [settings])
}

/**
 * Budget of the "전체" tab for the month on screen: the sum of the group budgets + "그룹 없는 지출" when the
 * household has groups, else the month config's budget (default 1,000,000). 0 = not set.
 */
export function useMonthTotalBudget(): number {
  const currentDate = useApp((s) => s.currentDate)
  const configs = useApp((s) => s.monthlyConfigs)
  const groups = useApp((s) => s.paymentGroups)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const settings = useApp((s) => s.householdSettings)
  return useMemo(
    () => totalGroupBudgetFor(yearMonth(currentDate), groups, groupBudgets, settings) ?? monthlyBudgetInfo(currentDate, configs).budget,
    [currentDate, configs, groups, groupBudgets, settings],
  )
}

/**
 * Hidden keys that apply to the current tab's chips (H ∩ tabKeys; "all" tab: stale keys dropped, no payment
 * sources → empty = everything shown). Use this for display, not the raw stored keys.
 */
export function useEffectiveHiddenKeySet(): Set<string> {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const groups = useApp((s) => s.paymentGroups)
  const groupKey = useSelectedGroupKey()
  const hidden = useHiddenKeySet()
  return useMemo(
    () => tabEffectiveHiddenKeys(hidden, transactions, sources, groups, groupKey),
    [hidden, transactions, sources, groups, groupKey],
  )
}

/**
 * Live transactions in the current tab's scope under the chip filter (calendar, dashboard, budget bar,
 * selected-day list — contract §4, GROUPS_PLAN §4).
 */
export function useScopedTransactions(): Transaction[] {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const groups = useApp((s) => s.paymentGroups)
  const groupKey = useSelectedGroupKey()
  const hidden = useHiddenKeySet()
  return useMemo(
    () => applyTabScope(transactions, hidden, sources, groups, groupKey),
    [transactions, hidden, sources, groups, groupKey],
  )
}

/** All live transactions (list / graph screens use the unfiltered scope). */
export function useAllTransactions(): Transaction[] {
  const transactions = useApp((s) => s.transactions)
  return useMemo(() => transactions.filter((t) => !t.deleted), [transactions])
}

/** Live payment sources in display order (group order, sortOrder, name; sources without a group last). */
export function usePaymentSources(): PaymentSource[] {
  const sources = useApp((s) => s.paymentSources)
  const groups = useApp((s) => s.paymentGroups)
  return useMemo(() => displayOrderedSources(sources, groups), [sources, groups])
}

/** Live payment sources by lowercase id. */
export function usePaymentSourceMap(): Map<string, PaymentSource> {
  const sources = usePaymentSources()
  return useMemo(() => new Map(sources.map((s) => [s.id.toLowerCase(), s])), [sources])
}

/** Chip keys of the current tab ("all": every live source + "unassigned" when shown; group: its sources). */
export function useChipKeys(): string[] {
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const groups = useApp((s) => s.paymentGroups)
  const groupKey = useSelectedGroupKey()
  return useMemo(() => tabChipKeys(transactions, sources, groups, groupKey), [transactions, sources, groups, groupKey])
}

/**
 * True when the current tab has chips and every one is hidden: the calendar, dashboard and selected-day
 * list show nothing ("선택한 분류가 없어요").
 */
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
