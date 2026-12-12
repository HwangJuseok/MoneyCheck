import { useMemo } from 'react'
import { ALL_GROUP_KEY, budgetStatus, groupBudgetFor, totals, yearMonth } from '../domain'
import { useApp } from '../data/appStore'
import { useBudgetBasis, usePaymentGroups, useScopedTransactions, useSelectedGroupKey } from '../data/selectors'

/**
 * Month totals + budget status of the current tab's filtered scope (iOS DashboardView). The budget period
 * follows the household basis; the amount is the month budget on the "전체" tab, the group's budget of the
 * month on a group tab (GROUPS_PLAN §4).
 */
export function useMonthSummary() {
  const currentDate = useApp((s) => s.currentDate)
  const monthlyConfigs = useApp((s) => s.monthlyConfigs)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const scoped = useScopedTransactions()
  const basis = useBudgetBasis()
  const groupKey = useSelectedGroupKey()
  const groups = usePaymentGroups()
  const group = groupKey === ALL_GROUP_KEY ? undefined : groups.find((g) => g.id.toLowerCase() === groupKey)

  const sum = useMemo(() => totals(scoped, currentDate), [scoped, currentDate])
  const status = useMemo(() => {
    const budget = group ? groupBudgetFor(group.id, yearMonth(currentDate), groups, groupBudgets) : undefined
    return budgetStatus(currentDate, monthlyConfigs, scoped, { basis, budget })
  }, [currentDate, monthlyConfigs, scoped, basis, group, groups, groupBudgets])

  return { currentDate, sum, status, group }
}
