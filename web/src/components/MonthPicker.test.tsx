import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { makeDate } from '../domain'
import { createMemoryRepo } from '../data/memoryRepo'
import { createMemoryStorage } from '../data/storage'
import { createAppStore } from '../data/store'
import { MonthPicker } from './MonthPicker'
import {
  canStepPickerYear,
  clampPickerYear,
  MONTH_PICKER_MIN_YEAR,
  monthCells,
  monthDelta,
  monthPickerMaxYear,
  monthPickerTriggerLabel,
  stepPickerYear,
} from './monthPickerLogic'
import { TopBar } from './TopBar'
import { monthTitle, splitMonthTitle } from './uiText'

const today = makeDate(2026, 12, 12)
const noop = () => undefined

function setupStore() {
  const repo = createMemoryRepo({ household: { id: 'h', name: '테스트', role: 'owner', inviteCode: null, inviteExpiresAt: null, members: [] } })
  return createAppStore({ repo, storage: createMemoryStorage(), mode: 'demo', today: () => today, isOnline: () => true })
}

const picker = (currentDate: Date, todayDate = today) =>
  renderToStaticMarkup(<MonthPicker currentDate={currentDate} today={todayDate} onPick={noop} onToday={noop} onClose={noop} />)

describe('year range and arrows', () => {
  it('offers 2000 … this year + 5', () => {
    expect(MONTH_PICKER_MIN_YEAR).toBe(2000)
    expect(monthPickerMaxYear(today)).toBe(2031)
  })
  it('opens on the calendar year, clamped into the range', () => {
    expect(clampPickerYear(2025, today)).toBe(2025)
    expect(clampPickerYear(1998, today)).toBe(2000)
    expect(clampPickerYear(2040, today)).toBe(2031)
  })
  it('steps one year and stops at the ends', () => {
    expect(stepPickerYear(2026, 1, today)).toBe(2027)
    expect(stepPickerYear(2026, -1, today)).toBe(2025)
    expect(stepPickerYear(2000, -1, today)).toBe(2000)
    expect(stepPickerYear(2031, 1, today)).toBe(2031)
    expect(canStepPickerYear(2000, -1, today)).toBe(false)
    expect(canStepPickerYear(2000, 1, today)).toBe(true)
    expect(canStepPickerYear(2031, 1, today)).toBe(false)
    expect(canStepPickerYear(2030, 1, today)).toBe(true)
  })
})

describe('month cells', () => {
  it('lists 1월…12월 and marks the shown month and this month', () => {
    const cells = monthCells(2026, makeDate(2026, 3, 15), today)
    expect(cells.map((c) => c.label)).toEqual(['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'])
    expect(cells[2].ariaLabel).toBe('2026년 3월')
    expect(cells.filter((c) => c.selected).map((c) => c.month)).toEqual([3])
    expect(cells.filter((c) => c.isTodayMonth).map((c) => c.month)).toEqual([12])
  })
  it('marks nothing in another year', () => {
    const cells = monthCells(2024, makeDate(2026, 3, 15), today)
    expect(cells.some((c) => c.selected || c.isTodayMonth)).toBe(false)
  })
})

describe('picking a month', () => {
  it('computes the month delta across years', () => {
    expect(monthDelta(makeDate(2026, 12, 12), 2026, 12)).toBe(0)
    expect(monthDelta(makeDate(2026, 12, 12), 2025, 3)).toBe(-21)
    expect(monthDelta(makeDate(2026, 1, 31), 2027, 2)).toBe(13)
  })
  it('moves the calendar to that year/month like moveMonth and keeps the selected day', () => {
    const store = setupStore()
    const selected = makeDate(2026, 12, 5)
    store.getState().setSelectedDate(selected)
    store.getState().setCurrentDate(makeDate(2026, 12, 31))

    const pick = (year: number, month: number) => store.getState().moveMonth(monthDelta(store.getState().currentDate, year, month))

    pick(2025, 3)
    expect(store.getState().currentDate.getFullYear()).toBe(2025)
    expect(store.getState().currentDate.getMonth() + 1).toBe(3)
    expect(store.getState().selectedDate).toBe(selected)

    pick(2027, 2) // the day is clamped like moveMonth (31 → 28)
    expect(store.getState().currentDate).toEqual(makeDate(2027, 2, 28))

    pick(2000, 1)
    expect(store.getState().currentDate.getFullYear()).toBe(2000)
    expect(store.getState().currentDate.getMonth()).toBe(0)
  })
  it('오늘 goes back to today (calendar and selected day)', () => {
    const store = setupStore()
    store.getState().setCurrentDate(makeDate(2020, 5, 1))
    store.getState().setSelectedDate(makeDate(2020, 5, 1))
    store.getState().goToday()
    expect(store.getState().currentDate).toEqual(today)
    expect(store.getState().selectedDate).toEqual(today)
  })
})

describe('MonthPicker markup', () => {
  it('is a labelled dialog with the year header, 12 months and 오늘', () => {
    const html = picker(makeDate(2026, 3, 1))
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="연도와 월 선택"')
    expect(html).toContain('2026년</span>')
    expect(html.match(/aria-pressed=/g)).toHaveLength(12)
    expect(html).toContain('aria-label="2026년 3월" aria-pressed="true"')
    expect(html).toContain('aria-label="2026년 1월" aria-pressed="false"')
    expect(html).toContain('aria-current="date"')
    expect(html).toContain('>오늘</button>')
  })
  it('disables the year arrow at the ends', () => {
    const first = picker(makeDate(2000, 1, 1))
    expect(first).toMatch(/aria-label="이전 연도" disabled=""/)
    expect(first).not.toMatch(/aria-label="다음 연도" disabled=""/)
    const last = picker(makeDate(2031, 6, 1))
    expect(last).toMatch(/aria-label="다음 연도" disabled=""/)
    expect(last).not.toMatch(/aria-label="이전 연도" disabled=""/)
    const out = picker(makeDate(1995, 6, 1))
    expect(out).toContain('2000년</span>')
    expect(out).not.toContain('aria-pressed="true"')
  })
  it('has no today marker when this month is not in the shown year', () => {
    expect(picker(makeDate(2025, 3, 1))).not.toContain('aria-current')
  })
})

describe('TopBar title', () => {
  it('is a closed dialog trigger named after the month', () => {
    expect(monthPickerTriggerLabel('12월')).toBe('12월, 연도와 월 선택')
    const html = renderToStaticMarkup(<TopBar onList={noop} onGraph={noop} />)
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain(', 연도와 월 선택"')
    expect(html).not.toContain('오늘 날짜로 이동')
    expect(html).not.toContain('role="dialog"')
  })
})

describe('TopBar layout (1안 아이콘만)', () => {
  const labels = (html: string) => [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1])

  it('puts ‹ month › first, then bare icons 검색 · 그래프 · 목록 · 설정', () => {
    const html = renderToStaticMarkup(<TopBar onList={noop} onGraph={noop} />)
    expect(labels(html)).toEqual(['이전 달', expect.stringContaining(', 연도와 월 선택'), '다음 달', '검색', '그래프', '목록', '설정'])
    expect(html).toContain('title="연도와 월 선택 (오늘로 이동: T)"')
    expect(html).toContain('title="검색"')
    expect(html).not.toContain('aria-pressed="true"')
  })

  it('marks the open right-panel view as pressed', () => {
    const html = renderToStaticMarkup(<TopBar onList={noop} onGraph={noop} listActive graphActive={false} />)
    expect(html).toMatch(/aria-label="목록" title="목록" aria-pressed="true" data-active="true"/)
    expect(html).toMatch(/aria-label="그래프" title="그래프" aria-pressed="false"/)
  })

  it('splits another year into a year part and a month part (two-line form on a narrow bar)', () => {
    expect(splitMonthTitle(monthTitle(makeDate(2025, 12, 1), today))).toEqual({ year: '2025년', month: '12월' })
    expect(splitMonthTitle(monthTitle(makeDate(2026, 3, 1), today))).toEqual({ month: '3월' })
    const thisYear = renderToStaticMarkup(<TopBar onList={noop} onGraph={noop} />)
    expect(thisYear).not.toContain('data-long')
    expect(thisYear).toMatch(/aria-live="polite"><span class="[^"]*titleMonth[^"]*">\d{1,2}월<\/span><\/span>/)
  })
})

describe('TopBar styles', () => {
  const css = readFileSync(new URL('./TopBar.module.css', import.meta.url), 'utf8')

  it('never wraps the month title and steps it down by the bar width', () => {
    expect(css).toMatch(/\n\.title {[^}]*white-space: nowrap;/)
    expect(css).toMatch(/\n\.title {[^}]*flex-shrink: 0;/)
    expect(css).toContain('container: topbar / inline-size;')
    expect(css).toMatch(/@container topbar \(max-width: [\d.]+px\) {\s*\.title\[data-long\] \.titleText {\s*flex-direction: column;/)
  })

  it('draws the icons bare: no circle ground, a capsule only when active', () => {
    const rule = css.slice(css.indexOf('\n.icon {'), css.indexOf('}', css.indexOf('\n.icon {')))
    expect(rule).not.toContain('background')
    expect(css).toMatch(/\.icon\[data-active\]::before {\s*background: var\(--p-btn\);/)
  })
})
