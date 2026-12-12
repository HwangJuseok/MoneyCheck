import { useMemo } from 'react'
import { ALL_GROUP_KEY, budgetStatus, groupBudgetFor, totals, won, yearMonth } from '../domain'
import { useApp } from '../data/appStore'
import { useBudgetBasis, usePaymentGroups, useScopedTransactions, useSelectedGroupKey } from '../data/selectors'
import styles from './Dashboard.module.css'
import { openGroupSettings } from './groupSettings'
import { budgetRemainingText, budgetUsageText } from './uiText'

/** One ledger line: label on the left, amount right-aligned. */
function Line({ title, amount, kind }: { title: string; amount: number; kind?: 'total' | 'yearly' }) {
  return (
    <div className={styles.line} data-kind={kind}>
      <dt className={styles.lineTitle}>{title}</dt>
      <dd className={styles.lineAmount}>{won(amount)}</dd>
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
      {/* Ledger: 수입, 지출, then the total under a double rule (the one signature mark). */}
      <dl className={styles.ledger}>
        <Line title="수입" amount={sum.income} />
        <Line title="지출" amount={sum.expense} />
        <Line title="월간 합계" amount={sum.monthlyNet} kind="total" />
        {showYearlyTotal && <Line title="연간 합계" amount={sum.yearlyNet} kind="yearly" />}
      </dl>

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
          <>
            {/* Ledger line under the bar: what is left (or "N원 초과", red-ink, over budget). */}
            {status.budget > 0 && (
              <dl className={styles.remaining}>
                <div className={styles.line} data-over={over || undefined}>
                  <dt className={styles.lineTitle}>남은 예산</dt>
                  <dd className={styles.lineAmount}>{budgetRemainingText(status)}</dd>
                </div>
              </dl>
            )}
            <span className={styles.caption}>{budgetUsageText(status, group?.name)}</span>
          </>
        )}
      </div>
    </section>
  )
}
