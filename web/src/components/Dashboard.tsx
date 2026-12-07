import { useMemo } from 'react'
import { ALL_GROUP_KEY, budgetStatus, groupBudgetFor, totals, won, yearMonth } from '../domain'
import { useApp } from '../data/appStore'
import { useBudgetBasis, usePaymentGroups, useScopedTransactions, useSelectedGroupKey } from '../data/selectors'
import styles from './Dashboard.module.css'
import { openGroupSettings } from './groupSettings'
import { budgetCaption } from './uiText'

function Stat({ title, amount, right }: { title: string; amount: number; right?: boolean }) {
  return (
    <div className={right ? `${styles.stat} ${styles.right}` : styles.stat}>
      <span className={styles.statTitle}>{title}</span>
      <span className={styles.statAmount}>{won(amount)}</span>
    </div>
  )
}

/**
 * Month summary + budget bar (iOS DashboardView) over the current tab's filtered scope. The budget period
 * follows the household basis; the amount is the month budget on the "전체" tab, the group's budget of the
 * month on a group tab (GROUPS_PLAN §4).
 */
export function Dashboard() {
  const currentDate = useApp((s) => s.currentDate)
  const monthlyConfigs = useApp((s) => s.monthlyConfigs)
  const groupBudgets = useApp((s) => s.groupBudgets)
  const showYearlyTotal = useApp((s) => s.prefs.showYearlyTotal)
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
  const over = status.progress > 1
  const unsetGroupBudget = group != null && status.budget <= 0
  const width = `${Math.min(Math.max(status.progress, 0), 1) * 100}%`

  return (
    <section className={styles.dashboard} aria-label="이번 달 요약">
      <div className={styles.columns}>
        <div className={styles.column}>
          <Stat title="수입" amount={sum.income} />
          <Stat title="지출" amount={sum.expense} />
        </div>
        <div className={`${styles.column} ${styles.columnRight}`}>
          <Stat title="월간 합계" amount={sum.monthlyNet} right />
          {showYearlyTotal && <Stat title="연간 합계" amount={sum.yearlyNet} right />}
        </div>
      </div>

      <div className={styles.budget}>
        <div
          className={styles.track}
          role="progressbar"
          aria-label="예산 사용률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(status.progress * 100)}
        >
          <div className={styles.fill} data-over={over || undefined} style={{ width }} />
        </div>
        {unsetGroupBudget ? (
          <span className={styles.caption}>
            예산이 설정되지 않았어요 ·{' '}
            <button type="button" className={styles.captionLink} onClick={openGroupSettings}>
              설정
            </button>
          </span>
        ) : (
          <span className={styles.caption} data-over={over || undefined}>
            {budgetCaption(status, group?.name)}
          </span>
        )}
      </div>
    </section>
  )
}
