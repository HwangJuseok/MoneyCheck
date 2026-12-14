// Groups (그룹) above payment sources (분류) and the group tabs of the main screen (docs/GROUPS_PLAN.md §1 §4).
// One hidden-key set per device; a tab only decides which chips are visible. With the "all" tab every
// function gives the same result as the plain totals.ts helpers.

import {
  applyScope,
  effectiveHiddenKeys,
  filterChipKeys,
  liveSourceIds,
  paymentSourceKey,
  sortedPaymentSources,
} from './totals'
import type { BudgetPeriodBasis, GroupBudget, HouseholdSetting, PaymentGroup, PaymentSource, Transaction } from './types'
import { BUDGET_PERIOD_BASIS_KEY, UNGROUPED_BUDGET_KEY } from './types'

/** Tab key of the "전체" tab (other tabs use the lowercase group uuid). */
export const ALL_GROUP_KEY = 'all'

type HiddenInput = ReadonlySet<string> | readonly string[]

function asSet(hidden: HiddenInput): ReadonlySet<string> {
  return hidden instanceof Set ? hidden : new Set(hidden as readonly string[])
}

/** Live groups sorted by sortOrder, then name. */
export function sortedGroups(groups: readonly PaymentGroup[]): PaymentGroup[] {
  return groups.filter((g) => !g.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko'))
}

/** Group id (lowercase) of a source, or null when it has none or the group is missing / deleted. */
function groupOf(source: PaymentSource, liveGroupIds: ReadonlySet<string>): string | null {
  const id = source.groupId?.toLowerCase()
  return id && liveGroupIds.has(id) ? id : null
}

/** The tab actually shown: `selectedKey` when it names a live group, else "all". */
export function effectiveGroupKey(selectedKey: string | null | undefined, groups: readonly PaymentGroup[]): string {
  const key = selectedKey?.toLowerCase()
  if (!key || key === ALL_GROUP_KEY) return ALL_GROUP_KEY
  return groups.some((g) => !g.deleted && g.id.toLowerCase() === key) ? key : ALL_GROUP_KEY
}

/**
 * Live sources in display order: by their group's order, then sortOrder, then name; sources without a
 * (live) group come last. Without live groups this is sortedPaymentSources.
 */
export function displayOrderedSources(sources: readonly PaymentSource[], groups: readonly PaymentGroup[]): PaymentSource[] {
  const sorted = sortedPaymentSources(sources)
  const order = new Map(sortedGroups(groups).map((g, i) => [g.id.toLowerCase(), i]))
  if (order.size === 0) return sorted
  const ids = new Set(order.keys())
  const rank = (s: PaymentSource) => {
    const g = groupOf(s, ids)
    return g == null ? order.size : order.get(g)!
  }
  // Array.prototype.sort is stable: equal ranks keep the sortOrder / name order.
  return sorted.sort((a, b) => rank(a) - rank(b))
}

/** Sources of the tab: all live sources ("all"), or the live sources of that group, in display order. */
export function tabSources(
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
): PaymentSource[] {
  const ordered = displayOrderedSources(sources, groups)
  const key = effectiveGroupKey(groupKey, groups)
  if (key === ALL_GROUP_KEY) return ordered
  return ordered.filter((s) => s.groupId?.toLowerCase() === key)
}

/**
 * Chip keys of the tab. "all": every live source + "unassigned" when there are unassigned transactions
 * (allKeys; empty when there are no live sources). Group tab: the keys of that group's sources only.
 */
export function tabChipKeys(
  transactions: readonly Transaction[],
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
): string[] {
  const key = effectiveGroupKey(groupKey, groups)
  if (key === ALL_GROUP_KEY) {
    const all = filterChipKeys(transactions, sources)
    if (all.length === 0) return all
    const ordered = displayOrderedSources(sources, groups).map((s) => s.id.toLowerCase())
    return all.length > ordered.length ? [...ordered, ...all.slice(ordered.length)] : ordered
  }
  return tabSources(sources, groups, key).map((s) => s.id.toLowerCase())
}

/** Hidden keys that apply in the tab: H ∩ tabKeys ("all": same as effectiveHiddenKeys). */
export function tabEffectiveHiddenKeys(
  hidden: HiddenInput,
  transactions: readonly Transaction[],
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
): Set<string> {
  const set = asSet(hidden)
  if (effectiveGroupKey(groupKey, groups) === ALL_GROUP_KEY) return effectiveHiddenKeys(set, transactions, sources)
  return new Set(tabChipKeys(transactions, sources, groups, groupKey).filter((k) => set.has(k)))
}

/**
 * Transactions in the tab's scope (calendar, dashboard, budget bar, selected-day list). "all": applyScope.
 * Group tab: live transactions whose filter key is one of the tab's keys and not hidden.
 */
export function applyTabScope(
  transactions: readonly Transaction[],
  hidden: HiddenInput,
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
): Transaction[] {
  const set = asSet(hidden)
  if (effectiveGroupKey(groupKey, groups) === ALL_GROUP_KEY) return applyScope(transactions, set, sources)
  const keys = new Set(tabChipKeys(transactions, sources, groups, groupKey).filter((k) => !set.has(k)))
  if (keys.size === 0) return []
  const ids = liveSourceIds(sources)
  return transactions.filter((tx) => !tx.deleted && keys.has(paymentSourceKey(tx, ids)))
}

/**
 * "전체" chip in a tab. H ∩ tabKeys empty → H ∪ tabKeys (hide the tab's chips); otherwise H − tabKeys
 * (show them). Keys of other tabs are kept. Returns the new hidden list (H's order, then added keys).
 */
export function toggleAllInTab(hidden: readonly string[], tabKeys: readonly string[]): string[] {
  const tab = new Set(tabKeys)
  const anyHidden = hidden.some((k) => tab.has(k))
  if (anyHidden) return hidden.filter((k) => !tab.has(k))
  const set = new Set(hidden)
  return [...hidden, ...tabKeys.filter((k) => !set.has(k))]
}

/**
 * Default source of a new transaction in the tab: the single visible source of the tab (unassigned not
 * counted), else the last used one when it exists (and, in a group tab, belongs to that group), else null.
 */
export function defaultPaymentSourceIdForTab(
  hidden: HiddenInput,
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
  lastUsedId: string | null,
): string | null {
  const set = asSet(hidden)
  const inTab = tabSources(sources, groups, groupKey)
  const visible = inTab.filter((s) => !set.has(s.id.toLowerCase()))
  if (visible.length === 1) return visible[0].id.toLowerCase()
  const last = lastUsedId?.toLowerCase()
  if (last && inTab.some((s) => s.id.toLowerCase() === last)) return last
  return null
}

/**
 * Budget of a group for 'yyyy-MM': the month's override (non-null, not deleted) ?? the group's default.
 * 0 = not set. A missing / deleted group has no budget (0).
 */
export function groupBudgetFor(
  groupId: string,
  yearMonth: string,
  groups: readonly PaymentGroup[],
  groupBudgets: readonly GroupBudget[],
): number {
  const id = groupId.toLowerCase()
  const group = groups.find((g) => !g.deleted && g.id.toLowerCase() === id)
  if (!group) return 0
  const override = groupBudgets.find((b) => !b.deleted && b.groupId.toLowerCase() === id && b.yearMonth === yearMonth)
  return override?.budget ?? group.defaultBudget
}

/** Budget period basis of the household: 'calendar' when set so, else 'salary' (default). */
export function budgetPeriodBasis(settings: readonly HouseholdSetting[]): BudgetPeriodBasis {
  const setting = settings.find((s) => !s.deleted && s.key === BUDGET_PERIOD_BASIS_KEY)
  return setting?.value === 'calendar' ? 'calendar' : 'salary'
}

/** "그룹 없는 지출" budget (household_settings 'ungrouped_budget'): a finite number >= 0, else 0. */
export function ungroupedBudget(settings: readonly HouseholdSetting[]): number {
  const setting = settings.find((s) => !s.deleted && s.key === UNGROUPED_BUDGET_KEY)
  const text = setting?.value.trim() ?? ''
  const value = text === '' ? 0 : Number(text)
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Budget of the "전체" tab for 'yyyy-MM' while the household has live groups: the sum of every live group's
 * budget of that month (groupBudgetFor) + the "그룹 없는 지출" budget. null without live groups (the tab then
 * uses the month config's budget, as before). 0 = not set.
 */
export function totalGroupBudgetFor(
  yearMonth: string,
  groups: readonly PaymentGroup[],
  groupBudgets: readonly GroupBudget[],
  settings: readonly HouseholdSetting[],
): number | null {
  const live = groups.filter((g) => !g.deleted)
  if (live.length === 0) return null
  let total = ungroupedBudget(settings)
  for (const group of live) total += groupBudgetFor(group.id, yearMonth, groups, groupBudgets)
  return total
}
