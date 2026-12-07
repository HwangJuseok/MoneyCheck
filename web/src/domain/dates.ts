// Date helpers. All calculations use the device's local calendar (gregorian), like iOS Calendar.current.

const WEEKDAY_SHORT = ['일', '월', '화', '수', '목', '금', '토'] as const
const WEEKDAY_LONG = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'] as const

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/

/** 'yyyy-MM-dd' of the local calendar date. */
export function dayKey(date: Date): string {
  return `${pad4(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function isDayKey(value: string): boolean {
  const m = DAY_KEY_RE.exec(value)
  if (!m) return false
  const month = Number(m[2])
  const day = Number(m[3])
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(Number(m[1]), month)
}

/** 'yyyy-MM-dd' → local midnight. Throws RangeError for malformed input. */
export function parseDayKey(key: string): Date {
  const m = DAY_KEY_RE.exec(key)
  if (!m || !isDayKey(key)) throw new RangeError(`Invalid day key: ${key}`)
  return makeDate(Number(m[1]), Number(m[2]), Number(m[3]))
}

/** 'yyyy-MM' of the local calendar date. */
export function yearMonth(date: Date): string {
  return `${pad4(date.getFullYear())}-${pad2(date.getMonth() + 1)}`
}

/** 'yyyy-MM' → local midnight of the 1st. Throws RangeError for malformed input. */
export function parseYearMonth(ym: string): Date {
  const m = YEAR_MONTH_RE.exec(ym)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new RangeError(`Invalid year-month: ${ym}`)
  return makeDate(Number(m[1]), Number(m[2]), 1)
}

/** 'yyyy-MM' shifted by `offset` months. */
export function shiftYearMonth(ym: string, offset: number): string {
  const d = parseYearMonth(ym)
  return yearMonth(makeDate(d.getFullYear(), d.getMonth() + 1 + offset, 1))
}

/** Local date from year / 1-based month / day. Month and day overflow like the Date constructor. */
export function makeDate(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day)
}

/** Number of days in a 1-based month. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function startOfDay(date: Date): Date {
  return makeDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

/** 23:59:59.999 of the same day. */
export function endOfDay(date: Date): Date {
  const d = startOfDay(date)
  d.setHours(23, 59, 59, 999)
  return d
}

export function startOfMonth(date: Date): Date {
  return makeDate(date.getFullYear(), date.getMonth() + 1, 1)
}

/** Local midnight of the last day of the month. */
export function endOfMonth(date: Date): Date {
  return makeDate(date.getFullYear(), date.getMonth() + 2, 0)
}

export function addDays(date: Date, days: number): Date {
  return makeDate(date.getFullYear(), date.getMonth() + 1, date.getDate() + days)
}

/** Same as Calendar.date(byAdding: .month): day is clamped to the target month's length. */
export function addMonths(date: Date, months: number): Date {
  const first = makeDate(date.getFullYear(), date.getMonth() + 1 + months, 1)
  const day = Math.min(date.getDate(), daysInMonth(first.getFullYear(), first.getMonth() + 1))
  return makeDate(first.getFullYear(), first.getMonth() + 1, day)
}

export function isSameDay(a: Date, b: Date): boolean {
  return dayKey(a) === dayKey(b)
}

export function isSameMonth(a: Date, b: Date): boolean {
  return yearMonth(a) === yearMonth(b)
}

/** 1 = Sunday … 7 = Saturday (iOS Calendar weekday). */
export function weekdayNumber(date: Date): number {
  return date.getDay() + 1
}

export interface BudgetPeriod {
  /** Local midnight of the first day. */
  start: Date
  /** 23:59:59.999 of the last day. */
  end: Date
  startKey: string
  endKey: string
}

/** Salary date of (year, month + monthOffset), clamped to that month's last day (iOS clampedSalaryDate). */
function clampedSalaryDate(year: number, month: number, monthOffset: number, salaryDay: number): Date {
  const shifted = makeDate(year, month + monthOffset, 1)
  const y = shifted.getFullYear()
  const m = shifted.getMonth() + 1
  const day = Math.min(Math.max(Math.trunc(salaryDay), 1), daysInMonth(y, m))
  return makeDate(y, m, day)
}

/**
 * Settlement period that contains `target` (port of iOS Date.budgetPeriod).
 * Salary day 25: Sep 16 → Aug 25 ~ Sep 24, Sep 28 → Sep 25 ~ Oct 24.
 * A salary day missing in a month (e.g. 31 in February) is that month's last day.
 */
export function budgetPeriod(target: Date, salaryDay: number): BudgetPeriod {
  const year = target.getFullYear()
  const month = target.getMonth() + 1
  const targetDay = target.getDate()
  const thisMonthSalary = clampedSalaryDate(year, month, 0, salaryDay)

  let start: Date
  let nextSalary: Date
  if (targetDay >= thisMonthSalary.getDate()) {
    start = thisMonthSalary
    nextSalary = clampedSalaryDate(year, month, 1, salaryDay)
  } else {
    start = clampedSalaryDate(year, month, -1, salaryDay)
    nextSalary = thisMonthSalary
  }
  const last = addDays(nextSalary, -1)
  return {
    start: startOfDay(start),
    end: endOfDay(last),
    startKey: dayKey(start),
    endKey: dayKey(last),
  }
}

/**
 * 42 consecutive days (6 weeks) for a month calendar, starting on `startWeekday`
 * (1 = Sunday, 2 = Monday). Port of iOS generateCalendarDates.
 */
export function calendarGrid42(monthDate: Date, startWeekday: 1 | 2 = 1): Date[] {
  const start = startOfMonth(monthDate)
  const daysToSubtract = (weekdayNumber(start) - startWeekday + 7) % 7
  const first = addDays(start, -daysToSubtract)
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}

/** Weekday header labels for the calendar ('일' … '토'), starting on `startWeekday`. */
export function weekdayHeaders(startWeekday: 1 | 2 = 1): string[] {
  return Array.from({ length: 7 }, (_, i) => WEEKDAY_SHORT[(startWeekday - 1 + i) % 7])
}

/** "2026년 09월" */
export function koreanYearMonth(date: Date): string {
  return `${pad4(date.getFullYear())}년 ${pad2(date.getMonth() + 1)}월`
}

/** "2026년 09월 17일 목요일" (yyyy년 MM월 dd일 EEEE) */
export function koreanDateAndWeekday(date: Date): string {
  return `${koreanYearMonth(date)} ${pad2(date.getDate())}일 ${WEEKDAY_LONG[date.getDay()]}`
}

/** "9월 17일" */
export function koreanMonthDay(date: Date): string {
  return `${date.getMonth() + 1}월 ${date.getDate()}일`
}

/** "9월 17일 (목)" */
export function koreanDayHeader(date: Date): string {
  return `${koreanMonthDay(date)} (${WEEKDAY_SHORT[date.getDay()]})`
}

/** "9/17" */
export function shortMonthDay(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`
}

/** "2026.09.17 목요일" */
export function dottedDateWithWeekday(date: Date): string {
  return `${pad4(date.getFullYear())}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${WEEKDAY_LONG[date.getDay()]}`
}
