import { useMemo } from 'react'
import { ALL_GROUP_KEY, budgetStatus, groupBudgetFor, totalGroupBudgetFor, totals, yearMonth } from '../domain'
import { useApp } from '../data/appStore'
import { useBudgetBasis, usePaymentGroups, useScopedTransactions, useSelectedGroupKey } from '../data/selectors'

/**
 * Month totals + budget status of the current tab's filtered scope (iOS DashboardView). The budget period
 * follows the household basis. The amount on a group tab is the group's budget of the month; on the "전체" tab
 * it is the sum of the group budgets + "그룹 없는 지출" when the household has groups, else the month config's
 * budget (GROUPS_PLAN §4).
 */
export function useMonthSummary() {
  const currentDate = useApp((s) => s.currentDate)
  const monthlyConfigs = useApp((s) => s.monthlyConfigs)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const settings = useApp((s) => s.householdSettings)
  const scoped = useScopedTransactions()
  const basis = useBudgetBasis()
  const groupKey = useSelectedGroupKey()
  const groups = usePaymentGroups()
  const group = groupKey === ALL_GROUP_KEY ? undefined : groups.find((g) => g.id.toLowerCase() === groupKey)

  const sum = useMemo(() => totals(scoped, currentDate), [scoped, currentDate])
  const status = useMemo(() => {
    const ym = yearMonth(currentDate)
    const budget = group
      ? groupBudgetFor(group.id, ym, groups, groupBudgets)
      : (totalGroupBudgetFor(ym, groups, groupBudgets, settings) ?? undefined)
    return budgetStatus(currentDate, monthlyConfigs, scoped, { basis, budget })
  }, [currentDate, monthlyConfigs, scoped, basis, group, groups, groupBudgets, settings])

  return { currentDate, sum, status, group }
}
