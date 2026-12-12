// Year/month picker logic for the main top bar title (iOS MonthYearPicker). Pure so it can be tested without a DOM.

/** First year the picker offers. */
export const MONTH_PICKER_MIN_YEAR = 2000

/** Last year the picker offers: five years after this year. */
export function monthPickerMaxYear(today: Date): number {
  return today.getFullYear() + 5
}

/** The year the picker opens on: the calendar's year, kept inside the offered range. */
export function clampPickerYear(year: number, today: Date): number {
  return Math.min(Math.max(year, MONTH_PICKER_MIN_YEAR), monthPickerMaxYear(today))
}

/** Whether the ‹ / › year arrow can move from `year` (disabled at the ends of the range). */
export function canStepPickerYear(year: number, delta: -1 | 1, today: Date): boolean {
  const next = year + delta
  return next >= MONTH_PICKER_MIN_YEAR && next <= monthPickerMaxYear(today)
}

/** The shown year after an arrow tap; stays put at the ends. */
export function stepPickerYear(year: number, delta: -1 | 1, today: Date): number {
  return canStepPickerYear(year, delta, today) ? year + delta : year
}

/** Months from `from`'s month to `year`/`month` (1-based), for the store's moveMonth. */
export function monthDelta(from: Date, year: number, month: number): number {
  return (year - from.getFullYear()) * 12 + (month - 1 - from.getMonth())
}

export interface MonthCell {
  /** 1-based month. */
  month: number
  /** "3월" */
  label: string
  /** "2026년 3월" (screen readers) */
  ariaLabel: string
  /** The month the calendar shows now. */
  selected: boolean
  /** This month (today). */
  isTodayMonth: boolean
}

/** The 12 cells for `shownYear`, marking the calendar's month and today's month. */
export function monthCells(shownYear: number, currentDate: Date, today: Date): MonthCell[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1
    return {
      month,
      label: `${month}월`,
      ariaLabel: `${shownYear}년 ${month}월`,
      selected: shownYear === currentDate.getFullYear() && i === currentDate.getMonth(),
      isTodayMonth: shownYear === today.getFullYear() && i === today.getMonth(),
    }
  })
}

/** Accessible name of the title button: "12월, 연도와 월 선택". */
export function monthPickerTriggerLabel(title: string): string {
  return `${title}, 연도와 월 선택`
}
