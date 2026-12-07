import { useMemo } from 'react'
import { budgetStatus, totals, won } from '../domain'
import { useApp } from '../data/appStore'
import { useScopedTransactions } from '../data/selectors'
import styles from './Dashboard.module.css'
import { budgetCaption } from './uiText'

function Stat({ title, amount, right }: { title: string; amount: number; right?: boolean }) {
  return (
    <div className={right ? `${styles.stat} ${styles.right}` : styles.stat}>
      <span className={styles.statTitle}>{title}</span>
      <span className={styles.statAmount}>{won(amount)}</span>
    </div>
  )
}

/** Month summary + budget bar (iOS DashboardView), using the payment-source filtered scope. */
export function Dashboard() {
  const currentDate = useApp((s) => s.currentDate)
  const monthlyConfigs = useApp((s) => s.monthlyConfigs)
  const showYearlyTotal = useApp((s) => s.prefs.showYearlyTotal)
  const scoped = useScopedTransactions()

  const sum = useMemo(() => totals(scoped, currentDate), [scoped, currentDate])
  const status = useMemo(() => budgetStatus(currentDate, monthlyConfigs, scoped), [currentDate, monthlyConfigs, scoped])
  const over = status.progress > 1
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
        <span className={styles.caption} data-over={over || undefined}>
          {budgetCaption(status)}
        </span>
      </div>
    </section>
  )
}
