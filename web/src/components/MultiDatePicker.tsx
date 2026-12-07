import { useMemo, useState } from 'react'
import {
  addMonths,
  calendarGrid42,
  dayKey,
  isDayKey,
  koreanDayHeader,
  koreanYearMonth,
  parseDayKey,
  startOfMonth,
  weekdayHeaders,
} from '../domain'
import { PeriodNavigator } from './PeriodNavigator'
import styles from './MultiDatePicker.module.css'

export interface MultiDatePickerProps {
  /** Selected 'yyyy-MM-dd' keys. */
  selected: readonly string[]
  /** Called with the tapped day key (the caller adds or removes it). */
  onToggle: (key: string) => void
  /** 1 = Sunday, 2 = Monday. */
  startWeekday?: 1 | 2
  /** Month shown first (default: first selected day, else today). */
  initialMonth?: Date
  /** Accessible name. */
  label?: string
}

/** Month grid where several days can be picked (iOS MultiDatePicker). */
export function MultiDatePicker({ selected, onToggle, startWeekday = 1, initialMonth, label = '날짜 선택' }: MultiDatePickerProps) {
  const [month, setMonth] = useState(() =>
    startOfMonth(initialMonth ?? (selected[0] && isDayKey(selected[0]) ? parseDayKey(selected[0]) : new Date())),
  )
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const todayKey = dayKey(new Date())
  const cells = useMemo(() => {
    const grid = calendarGrid42(month, startWeekday)
    // Drop trailing weeks that lie entirely in the next month.
    const weeks = Array.from({ length: 6 }, (_, w) => grid.slice(w * 7, w * 7 + 7))
    return weeks.filter((week) => week.some((d) => d.getMonth() === month.getMonth())).flat()
  }, [month, startWeekday])
  const headers = weekdayHeaders(startWeekday)

  return (
    <div className={styles.picker} role="group" aria-label={label}>
      <PeriodNavigator
        title={koreanYearMonth(month)}
        onPrev={() => setMonth(addMonths(month, -1))}
        onNext={() => setMonth(addMonths(month, 1))}
        prevLabel="이전 달"
        nextLabel="다음 달"
      />
      <div className={styles.grid}>
        {headers.map((h) => (
          <span key={h} className={styles.weekday} data-day={h} aria-hidden="true">
            {h}
          </span>
        ))}
        {cells.map((date) => {
          const key = dayKey(date)
          if (date.getMonth() !== month.getMonth()) return <span key={key} aria-hidden="true" />
          const isSelected = selectedSet.has(key)
          return (
            <button
              key={key}
              type="button"
              className={styles.day}
              aria-pressed={isSelected}
              aria-label={koreanDayHeader(date)}
              data-today={key === todayKey || undefined}
              onClick={() => onToggle(key)}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}
