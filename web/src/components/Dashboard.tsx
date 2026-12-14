import { CircleAlert } from 'lucide-react'
import { formatNumber } from '../domain'
import { useApp } from '../data/appStore'
import { normalizeVisibility, SUMMARY_FIGURE_LABELS, visibleFigures, type HomeVisibility, type SummaryFigure } from '../data/homeLayout'
import { homeVisibility } from '../data/prefs'
import styles from './Dashboard.module.css'
import { openBudgetSettings } from './groupSettings'
import { useMonthSummary } from './useMonthSummary'
import { WonAmount } from './WonAmount'
import { budgetOverText, budgetUsageText } from './uiText'

function Figure({ title, value, align }: { title: string; value: number; align?: 'center' | 'end' }) {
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
 * Order of the figures in the DOM (reading order) and their alignment, by count (첫 화면 구성):
 * 4 = 2×2 (수입 | 월간 합계 / 지출 | 연간 합계), 3 = one row of three (start / center / end), 2 = one row of two
 * (start / end), 1 = one big figure.
 */
function figureLayout(figures: readonly SummaryFigure[]): { key: SummaryFigure; align?: 'center' | 'end' }[] {
  if (figures.length === 4) {
    return [
      { key: 'income' },
      { key: 'monthlyTotal', align: 'end' },
      { key: 'expense' },
      { key: 'yearlyTotal', align: 'end' },
    ]
  }
  if (figures.length === 3) return [{ key: figures[0] }, { key: figures[1], align: 'center' }, { key: figures[2], align: 'end' }]
  if (figures.length === 2) return [{ key: figures[0] }, { key: figures[1], align: 'end' }]
  return figures.map((key) => ({ key }))
}

interface DashboardProps {
  /** Visible figures and budget bar (첫 화면 구성); defaults to the stored prefs. */
  visibility?: HomeVisibility
  /**
   * Drawn as a band below the panel (요약 is not the first block): slightly smaller numbers and a 6px bar. The
   * band itself keeps the panel colors (components/HomeColumn.tsx).
   */
  detached?: boolean
}

/**
 * Month summary inside the header panel (design comp D): the visible figures of 수입 / 지출 / 월간 합계 /
 * 연간 합계 (always in that order, laid out by count), then the budget line and bar. Over budget the bar fills
 * to 100%, leaves a 2px gap and continues hatched for the overflow; the line turns into "예산보다 N원 더
 * 썼어요" with a warning icon, so the state never rests on color alone. A month without a budget shows only the
 * "예산이 설정되지 않았어요" line. Colors come from the panel (--p-*).
 */
export function Dashboard({ visibility, detached }: DashboardProps = {}) {
  const prefs = useApp((s) => s.prefs)
  const shown = visibility ? normalizeVisibility(visibility) : homeVisibility(prefs)
  const { sum, status, group } = useMonthSummary()
  const over = status.budget > 0 && status.remaining < 0
  const unsetGroupBudget = group != null && status.budget <= 0
  const progress = Math.max(status.progress, 0)
  // Over budget: the in-budget part takes budget ÷ spent of the bar, the hatched rest is the overflow.
  const fillWidth = over ? `${(1 / progress) * 100}%` : `${Math.min(progress, 1) * 100}%`
  const overText = budgetOverText(status)
  const values: Record<SummaryFigure, number> = {
    income: sum.income,
    expense: sum.expense,
    monthlyTotal: sum.monthlyNet,
    yearlyTotal: sum.yearlyNet,
  }
  const layout = figureLayout(visibleFigures(shown))

  return (
    <section className={styles.dashboard} data-detached={detached || undefined} aria-label="이번 달 요약">
      <dl className={styles.figures} data-count={layout.length}>
        {layout.map(({ key, align }) => (
          <Figure key={key} title={SUMMARY_FIGURE_LABELS[key]} value={values[key]} align={align} />
        ))}
      </dl>

      {shown.budgetBar && (
        <div className={styles.budget} data-over={over || undefined}>
          <div className={styles.budgetLine}>
            {unsetGroupBudget ? (
              <span className={styles.budgetCaption}>
                예산이 설정되지 않았어요 ·{' '}
                <button type="button" className={styles.captionLink} onClick={openBudgetSettings}>
                  설정
                </button>
              </span>
            ) : status.budget > 0 ? (
              <>
                <strong className={styles.budgetLead}>
                  {overText ? (
                    <>
                      <CircleAlert className={styles.warnIcon} size={16} strokeWidth={2.4} aria-hidden="true" />
                      예산보다 <span className={styles.budgetNumber}>{formatNumber(-status.remaining)}원</span> 더 썼어요
                    </>
                  ) : (
                    <>
                      남은 예산 <span className={styles.budgetNumber}>{formatNumber(status.remaining)}원</span>
                    </>
                  )}
                </strong>
                <span className={styles.budgetCaption}>{budgetUsageText(status, group?.name)}</span>
              </>
            ) : (
              <span className={styles.budgetCaption}>{budgetUsageText(status, group?.name)}</span>
            )}
          </div>
          {status.budget > 0 && (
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
          )}
        </div>
      )}
    </section>
  )
}
