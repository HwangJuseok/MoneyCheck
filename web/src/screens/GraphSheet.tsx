import { createElement, useId, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ALL_GROUP_KEY, formatNumber } from '../domain'
import { actions, useApp } from '../data/appStore'
import { useCategoryResolver, usePaymentGroups, useSelectedGroupKey } from '../data/selectors'
import { DonutChart } from '../components/DonutChart'
import { iconForSymbol } from '../components/icons'
import { PeriodNavigator } from '../components/PeriodNavigator'
import { SegmentedControl } from '../components/SegmentedControl'
import {
  GRAPH_PERIODS,
  categorySummaries,
  graphTransactions,
  percentText,
  periodRange,
  periodTitle,
  shiftPeriod,
  type GraphPeriod,
} from './GraphSheet.logic'
import styles from './GraphSheet.module.css'

type Mode = 'expense' | 'income'

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: 'expense', label: '지출' },
  { value: 'income', label: '수입' },
]

const PERIOD_NAV_LABELS: Record<GraphPeriod, [string, string]> = {
  주간: ['이전 주', '다음 주'],
  월간: ['이전 달', '다음 달'],
  년간: ['이전 해', '다음 해'],
}

export interface GraphContentProps {
  /** Desktop right panel: no sheet chrome, scrolls by itself. */
  embedded?: boolean
}

/**
 * Category donut + breakdown (iOS GraphView), grouped by resolved category. Uses the selected group tab's
 * transactions (전체 → all live ones); the payment-source chip filter does not apply.
 */
export function GraphContent({ embedded = false }: GraphContentProps) {
  const [period, setPeriod] = useState<GraphPeriod>('월간')
  const [mode, setMode] = useState<Mode>('expense')
  const currentDate = useApp((s) => s.currentDate)
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  const transactions = useApp((s) => s.transactions)
  const sources = useApp((s) => s.paymentSources)
  const groups = usePaymentGroups()
  const groupKey = useSelectedGroupKey()
  const scoped = useMemo(
    () => graphTransactions(transactions, sources, groups, groupKey),
    [transactions, sources, groups, groupKey],
  )
  const groupName = groupKey === ALL_GROUP_KEY ? null : (groups.find((g) => g.id.toLowerCase() === groupKey)?.name ?? null)
  const resolve = useCategoryResolver()
  const periodId = useId()

  const isIncome = mode === 'income'
  const summaries = useMemo(
    () => categorySummaries(scoped, periodRange(period, currentDate, startWeekday), isIncome, resolve),
    [scoped, period, currentDate, startWeekday, isIncome, resolve],
  )
  const total = summaries.reduce((sum, s) => sum + s.amount, 0)
  const [prevLabel, nextLabel] = PERIOD_NAV_LABELS[period]

  return (
    <div className={styles.root} data-embedded={embedded || undefined}>
      <div className={styles.controls}>
        <div className={styles.mode}>
          <SegmentedControl label="수입 지출 선택" options={MODE_OPTIONS} value={mode} onChange={setMode} />
        </div>
        <label htmlFor={periodId} className="visually-hidden">
          기간 설정
        </label>
        <span className={styles.periodMenu}>
          <select id={periodId} value={period} onChange={(e) => setPeriod(e.target.value as GraphPeriod)}>
            {GRAPH_PERIODS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <ChevronDown size={12} strokeWidth={3} aria-hidden="true" />
        </span>
      </div>

      <PeriodNavigator
        size="md"
        title={periodTitle(period, currentDate, startWeekday)}
        prevLabel={prevLabel}
        nextLabel={nextLabel}
        onPrev={() => actions().setCurrentDate(shiftPeriod(period, currentDate, -1))}
        onNext={() => actions().setCurrentDate(shiftPeriod(period, currentDate, 1))}
      />
      {groupName && (
        <p className={styles.group}>
          <span className="visually-hidden">그룹 </span>
          {groupName}
        </p>
      )}

      {summaries.length === 0 ? (
        <p className={styles.empty}>작성된 내역이 없어요</p>
      ) : (
        <div className={styles.report}>
          <DonutChart
            segments={summaries.map((s) => ({ key: s.category.key, value: s.amount, color: s.category.color, label: s.category.name }))}
            centerCaption={isIncome ? '총 수입' : '총 지출'}
            centerValue={`${formatNumber(total)}원`}
          />
          <section className={styles.breakdown} aria-labelledby={`${periodId}-list`}>
            <h3 id={`${periodId}-list`} className={styles.breakdownTitle}>
              카테고리별 상세 비율
            </h3>
            <ul className={styles.list}>
              {summaries.map((s) => (
                <li key={s.category.key} className={styles.row}>
                  <span className={styles.dot} style={{ background: s.category.color }} aria-hidden="true" />
                  <span className={styles.icon} style={{ color: s.category.color }} aria-hidden="true">
                    {createElement(iconForSymbol(s.category.iconName), { size: 15, strokeWidth: 2.2 })}
                  </span>
                  <span className={styles.name}>{s.category.name}</span>
                  <span className={styles.percent}>{percentText(s.percentage)}</span>
                  <span className={styles.amount}>{formatNumber(s.amount)}원</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}

/** Sheet router entry ({ kind: 'graph' }). */
export function GraphSheet() {
  return <GraphContent />
}
