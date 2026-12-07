import { describe, expect, it } from 'vitest'
import {
  budgetPeriod,
  calendarGrid42,
  dayKey,
  dottedDateWithWeekday,
  isDayKey,
  koreanDateAndWeekday,
  koreanDayHeader,
  koreanMonthDay,
  koreanYearMonth,
  makeDate,
  parseDayKey,
  shiftYearMonth,
  shortMonthDay,
  weekdayHeaders,
  yearMonth,
} from './dates'

const d = (y: number, m: number, day: number) => makeDate(y, m, day)

function period(target: Date, salaryDay: number): [string, string] {
  const p = budgetPeriod(target, salaryDay)
  return [p.startKey, p.endKey]
}

describe('dayKey / yearMonth', () => {
  it('formats local dates', () => {
    expect(dayKey(d(2026, 9, 7))).toBe('2026-09-07')
    expect(yearMonth(d(2026, 9, 7))).toBe('2026-09')
    expect(dayKey(parseDayKey('2026-12-31'))).toBe('2026-12-31')
    expect(parseDayKey('2026-02-03').getHours()).toBe(0)
  })

  it('validates and shifts', () => {
    expect(isDayKey('2026-02-29')).toBe(false)
    expect(isDayKey('2028-02-29')).toBe(true)
    expect(() => parseDayKey('2026/01/01')).toThrow(RangeError)
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('budgetPeriod (port of iOS Date.budgetPeriod)', () => {
  it('salary day 25', () => {
    expect(period(d(2026, 9, 16), 25)).toEqual(['2026-08-25', '2026-09-24'])
    expect(period(d(2026, 9, 28), 25)).toEqual(['2026-09-25', '2026-10-24'])
    expect(period(d(2026, 9, 25), 25)).toEqual(['2026-09-25', '2026-10-24'])
    expect(period(d(2026, 9, 24), 25)).toEqual(['2026-08-25', '2026-09-24'])
  })

  it('crosses year boundaries', () => {
    expect(period(d(2026, 12, 28), 25)).toEqual(['2026-12-25', '2027-01-24'])
    expect(period(d(2027, 1, 10), 25)).toEqual(['2026-12-25', '2027-01-24'])
  })

  it('salary day 31 is clamped per month', () => {
    // Feb 2026 has 28 days → clamped salary day is 28, so Feb 28 starts a new period.
    expect(period(d(2026, 2, 28), 31)).toEqual(['2026-02-28', '2026-03-30'])
    expect(period(d(2026, 2, 27), 31)).toEqual(['2026-01-31', '2026-02-27'])
    expect(period(d(2026, 3, 15), 31)).toEqual(['2026-02-28', '2026-03-30'])
    expect(period(d(2026, 3, 31), 31)).toEqual(['2026-03-31', '2026-04-29'])
    expect(period(d(2026, 4, 30), 31)).toEqual(['2026-04-30', '2026-05-30'])
  })

  it('leap year and day 1', () => {
    expect(period(d(2028, 2, 29), 30)).toEqual(['2028-02-29', '2028-03-29'])
    expect(period(d(2027, 1, 1), 1)).toEqual(['2027-01-01', '2027-01-31'])
  })

  it('returns start of day and end of day', () => {
    const p = budgetPeriod(d(2026, 9, 16), 25)
    expect(p.start.getTime()).toBe(d(2026, 8, 25).getTime())
    expect(dayKey(p.end)).toBe('2026-09-24')
    expect([p.end.getHours(), p.end.getMinutes(), p.end.getSeconds()]).toEqual([23, 59, 59])
  })
})

describe('calendarGrid42', () => {
  it('Sunday start (Dec 2026 begins on Tuesday)', () => {
    const grid = calendarGrid42(d(2026, 12, 7), 1)
    expect(grid).toHaveLength(42)
    expect(dayKey(grid[0])).toBe('2026-11-29')
    expect(grid[0].getDay()).toBe(0)
    expect(dayKey(grid[2])).toBe('2026-12-01')
    expect(dayKey(grid[41])).toBe('2027-01-09')
  })

  it('Monday start', () => {
    const grid = calendarGrid42(d(2026, 12, 7), 2)
    expect(dayKey(grid[0])).toBe('2026-11-30')
    expect(grid[0].getDay()).toBe(1)
    expect(dayKey(grid[41])).toBe('2027-01-10')
  })

  it('month starting on the start weekday begins at day 1', () => {
    // Feb 1 2026 is a Sunday.
    expect(dayKey(calendarGrid42(d(2026, 2, 14), 1)[0])).toBe('2026-02-01')
    expect(dayKey(calendarGrid42(d(2026, 2, 14), 2)[0])).toBe('2026-01-26')
  })

  it('weekday headers', () => {
    expect(weekdayHeaders(1)).toEqual(['일', '월', '화', '수', '목', '금', '토'])
    expect(weekdayHeaders(2)).toEqual(['월', '화', '수', '목', '금', '토', '일'])
  })
})

describe('Korean labels', () => {
  it('formats like the iOS DateFormatters', () => {
    const date = d(2026, 12, 7) // Monday
    expect(koreanDayHeader(date)).toBe('12월 7일 (월)')
    expect(koreanDateAndWeekday(date)).toBe('2026년 12월 07일 월요일')
    expect(koreanYearMonth(d(2026, 9, 17))).toBe('2026년 09월')
    expect(koreanMonthDay(d(2026, 9, 17))).toBe('9월 17일')
    expect(shortMonthDay(d(2026, 9, 17))).toBe('9/17')
    expect(dottedDateWithWeekday(d(2026, 9, 17))).toBe('2026.09.17 목요일')
  })
})
