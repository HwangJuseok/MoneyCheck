import { CircleAlert } from 'lucide-react'
import { formatNumber } from '../domain'
import { useApp } from '../data/appStore'
import styles from './Dashboard.module.css'
import { openGroupSettings } from './groupSettings'
import { useMonthSummary } from './useMonthSummary'
import { WonAmount } from './WonAmount'
import { budgetOverText, budgetUsageText } from './uiText'

function Figure({ title, value, align }: { title: string; value: number; align?: 'end' }) {
  return (
    <div className={styles.figure} data-align={align}>
      <dt className={styles.figureTitle}>{title}</dt>
      <dd className={styles.figureAmount}>
        <WonAmount value={value} />
      </dd>
    </div>
  )
}

/**
 * Month summary inside the header panel (design comp D): 수입 / 월간 합계 / 지출 / 연간 합계 as four equal
 * figures, then the budget line and bar. Over budget the bar fills to 100%, leaves a 2px gap and continues
 * hatched for the overflow; the line turns into "예산보다 N원 더 썼어요" with a warning icon, so the state never
 * rests on color alone. Colors come from the panel (--p-*).
 */
export function Dashboard() {
  const showYearlyTotal = useApp((s) => s.prefs.showYearlyTotal)
  const { sum, status, group } = useMonthSummary()
  const over = status.budget > 0 && status.remaining < 0
  const unsetGroupBudget = group != null && status.budget <= 0
  const progress = Math.max(status.progress, 0)
  // Over budget: the in-budget part takes budget ÷ spent of the bar, the hatched rest is the overflow.
  const fillWidth = over ? `${(1 / progress) * 100}%` : `${Math.min(progress, 1) * 100}%`
  const overText = budgetOverText(status)

  return (
    <section className={styles.dashboard} aria-label="이번 달 요약">
      <dl className={styles.figures} data-yearly={showYearlyTotal || undefined}>
        <Figure title="수입" value={sum.income} />
        <Figure title="월간 합계" value={sum.monthlyNet} align="end" />
        <Figure title="지출" value={sum.expense} />
        {showYearlyTotal && <Figure title="연간 합계" value={sum.yearlyNet} align="end" />}
      </dl>

      <div className={styles.budget} data-over={over || undefined}>
        <div className={styles.budgetLine}>
          {unsetGroupBudget ? (
            <span className={styles.budgetCaption}>
              예산이 설정되지 않았어요 ·{' '}
              <button type="button" className={styles.captionLink} onClick={openGroupSettings}>
                설정
              </button>
            </span>
          ) : status.budget > 0 ? (
            <>
              <strong className={styles.budgetLead}>
                {overText ? (
                  <>
                    <CircleAlert className={styles.warnIcon} size={16} strokeWidth={2.4} aria-hidden="true" />
                    예산보다 <span className={styles.budgetNumber}>{formatNumber(-status.remaining)}</span>원 더 썼어요
                  </>
                ) : (
                  <>
                    남은 예산 <span className={styles.budgetNumber}>{formatNumber(status.remaining)}</span>원
                  </>
                )}
              </strong>
              <span className={styles.budgetCaption}>{budgetUsageText(status, group?.name)}</span>
            </>
          ) : (
            <span className={styles.budgetCaption}>{budgetUsageText(status, group?.name)}</span>
          )}
        </div>
        <div
          className={styles.track}
          role="progressbar"
          aria-label="예산 사용률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(status.progress * 100)}
          aria-valuetext={overText ?? budgetUsageText(status, group?.name)}
        >
          <div className={styles.fill} style={{ width: fillWidth }} />
          {over && <div className={styles.overflow} />}
        </div>
      </div>
    </section>
  )
}
