import { useMemo, useRef } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import {
  calendarGrid42,
  dailyTotals,
  dayKey,
  daysInMonth,
  formatCompact,
  formatNumber,
  isSameDay,
  isSameMonth,
  koreanDateAndWeekday,
  parseDayKey,
  weekdayHeaders,
  yearMonth,
  type DailyTotal,
} from '../domain'
import { actions, useApp } from '../data/appStore'
import { shiftWeek, weekAnchorDate, weekDates, weekRangeTitle } from '../data/homeLayout'
import { useScopedTransactions } from '../data/selectors'
import styles from './Calendar.module.css'
import { NumberedText } from './NumberedText'
import { dailySpendBasis, spendDotSize } from './spendDot'
import { useMonthSummary } from './useMonthSummary'

const SWIPE_THRESHOLD = 30
const WHEEL_THRESHOLD = 60
const WHEEL_COOLDOWN_MS = 450

function cellLabel(date: Date, total: DailyTotal | undefined): string {
  const parts = [koreanDateAndWeekday(date)]
  if (total?.income) parts.push(`수입 ${formatNumber(total.income)}원`)
  if (total?.expense) parts.push(`지출 ${formatNumber(total.expense)}원`)
  return parts.join(', ')
}

interface CalendarProps {
  /** 날짜별 금액 (첫 화면 구성). */
  showAmounts?: boolean
  /** 지출 원 (첫 화면 구성). */
  showSpendCircles?: boolean
  /** 주간 달력 layout: folds to the week of the selected day, with "한 달 보기" to expand. */
  weekly?: boolean
  /** Whether the weekly calendar is expanded to the month (not stored; back to a week on reload). */
  weekExpanded?: boolean
  onToggleWeek?: () => void
}

/**
 * Month calendar (iOS CustomCalendarView), payment-source filtered — the 씀씀이 지도 of design comp D. Each day
 * stacks date → amounts → a spending circle sized against the daily budget (spendDot.ts). A trailing week made
 * only of next-month days is left out. Amounts and circles can be turned off (첫 화면 구성); the cell height
 * follows (68 / 52 amounts only / 54 circles only / 40 neither). In the 주간 달력 layout only the week of the
 * selected day shows, with ‹ › to move a week and "한 달 보기" to expand.
 */
export function Calendar({ showAmounts = true, showSpendCircles = true, weekly = false, weekExpanded = false, onToggleWeek }: CalendarProps = {}) {
  const currentDate = useApp((s) => s.currentDate)
  const selectedDate = useApp((s) => s.selectedDate)
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  const scoped = useScopedTransactions()
  const showingWeek = weekly && !weekExpanded

  const { status } = useMonthSummary()
  const monthDates = useMemo(() => {
    const grid = calendarGrid42(currentDate, startWeekday)
    // Drop trailing weeks that hold no day of this month (a 4- or 5-week month).
    while (grid.length > 28 && grid.slice(-7).every((d) => !isSameMonth(d, currentDate))) grid.splice(-7)
    return grid
  }, [currentDate, startWeekday])
  const today = new Date()
  // Day of the shown week, as a key (a fresh Date, so nothing below can change it).
  const anchorKey = dayKey(weekAnchorDate(currentDate, selectedDate, new Date()))
  const week = useMemo(
    () => (showingWeek ? weekDates(parseDayKey(anchorKey), startWeekday) : null),
    [showingWeek, anchorKey, startWeekday],
  )
  const dates = week ?? monthDates
  const totals = useMemo(() => dailyTotals(scoped, [...monthDates, ...(week ?? [])]), [scoped, monthDates, week])
  // The circle basis is the whole month even while one week shows, so expanding keeps the sizes.
  const dailyBasis = useMemo(() => {
    const monthExpenses = monthDates.filter((d) => isSameMonth(d, currentDate)).map((d) => totals.get(dayKey(d))?.expense ?? 0)
    return dailySpendBasis(status.budget, daysInMonth(currentDate.getFullYear(), currentDate.getMonth() + 1), monthExpenses)
  }, [monthDates, totals, currentDate, status.budget])
  const headers = weekdayHeaders(startWeekday)

  // 한 주 앞뒤로: the selected day moves 7 days; another month becomes the shown month (selectDay).
  const moveWeek = (delta: number) => actions().selectDay(shiftWeek(parseDayKey(anchorKey), delta))

  // 좌우로 밀면 달이 바뀝니다(왼쪽 = 다음 달). 세로 드래그는 페이지 스크롤에 양보합니다.
  // 마우스 휠로 달을 넘기는 것은 페이지가 스크롤되지 않는 데스크탑 2열 화면에서만 합니다.
  const drag = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const wheel = useRef({ acc: 0, last: 0 })

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY }
    swiped.current = false
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const start = drag.current
    drag.current = null
    if (!start) return
    const dy = e.clientY - start.y
    const dx = e.clientX - start.x
    if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped.current = true
      // One week showing: the swipe moves a week.
      if (showingWeek) moveWeek(dx < 0 ? 1 : -1)
      else actions().moveMonth(dx < 0 ? 1 : -1)
    }
  }
  const onClickCapture = (e: React.MouseEvent) => {
    if (swiped.current) {
      swiped.current = false
      e.preventDefault()
      e.stopPropagation()
    }
  }
  const onWheel = (e: React.WheelEvent) => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    const w = wheel.current
    const now = performance.now()
    if (now - w.last < WHEEL_COOLDOWN_MS) return
    w.acc += e.deltaY
    if (Math.abs(w.acc) >= WHEEL_THRESHOLD) {
      actions().moveMonth(w.acc > 0 ? 1 : -1)
      w.acc = 0
      w.last = now
    }
  }

  return (
    <section
      className={styles.calendar}
      aria-label="달력"
      data-amounts={showAmounts || undefined}
      data-circles={showSpendCircles || undefined}
    >
      {weekly && (
        <div className={styles.weekControls}>
          {showingWeek && week && (
            <div className={styles.weekNav}>
              <button type="button" className={styles.weekArrow} aria-label="이전 주" onClick={() => moveWeek(-1)}>
                <ChevronLeft size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
              <span className={styles.weekTitle}>
                <NumberedText text={weekRangeTitle(week)} />
              </span>
              <button type="button" className={styles.weekArrow} aria-label="다음 주" onClick={() => moveWeek(1)}>
                <ChevronRight size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          <button type="button" className={styles.weekToggle} aria-expanded={!showingWeek} onClick={onToggleWeek}>
            {showingWeek ? '한 달 보기' : '한 주 보기'}
            {showingWeek ? (
              <ChevronDown size={16} strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <ChevronUp size={16} strokeWidth={2.4} aria-hidden="true" />
            )}
          </button>
        </div>
      )}
      <div className={styles.header} aria-hidden="true">
        {headers.map((day) => (
          <span key={day} data-weekday={day === '일' ? 'sun' : day === '토' ? 'sat' : undefined}>
            {day}
          </span>
        ))}
      </div>

      <div
        key={week ? `week-${dayKey(week[0])}` : yearMonth(currentDate)}
        className={styles.grid}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onClickCapture={onClickCapture}
        onWheel={onWheel}
      >
        {dates.map((date) => {
          const key = dayKey(date)
          const total = totals.get(key)
          const inMonth = isSameMonth(date, currentDate)
          const selected = isSameDay(date, selectedDate)
          const isToday = isSameDay(date, today)
          const weekday = date.getDay()
          const dot = spendDotSize(total?.expense ?? 0, dailyBasis)
          return (
            <button
              key={key}
              type="button"
              className={styles.cell}
              data-outside={!inMonth || undefined}
              data-selected={selected || undefined}
              data-today={isToday || undefined}
              data-weekday={weekday === 0 ? 'sun' : weekday === 6 ? 'sat' : undefined}
              aria-label={cellLabel(date, total)}
              aria-pressed={selected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => actions().selectDay(date)}
            >
              <span className={styles.day}>{date.getDate()}</span>
              {showAmounts && (
                <span className={styles.amounts} aria-hidden="true">
                  {total && total.income > 0 && <span className={styles.income}>+{formatCompact(total.income)}</span>}
                  {total && total.expense > 0 && <span className={styles.expense}>-{formatCompact(total.expense)}</span>}
                </span>
              )}
              {showSpendCircles && (
                <span className={styles.pit} aria-hidden="true">
                  {dot && (
                    <span
                      className={styles.dot}
                      data-capped={dot.capped || undefined}
                      style={{ width: dot.diameter, height: dot.diameter }}
                    />
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
