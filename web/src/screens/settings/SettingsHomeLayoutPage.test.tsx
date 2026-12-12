import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Calendar } from '../../components/Calendar'
import { Dashboard } from '../../components/Dashboard'
import { HomeColumn } from '../../components/HomeColumn'
import { ALL_VISIBLE, PRESET_VISIBILITY, type HomeBlock } from '../../data/homeLayout'
import { DEFAULT_PREFS, homeVisibilityPrefs, type Prefs } from '../../data/prefs'
import { SettingsCalendarPage } from './SettingsGeneralPages'
import { SettingsHomeLayoutView } from './SettingsHomeLayoutPage'
import { SettingsHub } from './SettingsHub'
import { SettingsSheet } from './SettingsSheet'
import { parseSettingsPage, SETTINGS_PAGE_TITLES } from './settingsUtil'

const noop = () => undefined
const page = () => renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page: 'homeLayout' }} close={noop} />)
const count = (html: string, needle: string) => html.split(needle).length - 1
// Server rendering reads the store's initial state, so page states are rendered from given prefs.
const view = (patch: Partial<Prefs> = {}) =>
  renderToStaticMarkup(<SettingsHomeLayoutView prefs={{ ...DEFAULT_PREFS, ...patch }} onBack={noop} />)

describe('settings hub', () => {
  it('has a 첫 화면 구성 row under 상단 색상 with the layout and preset', () => {
    const hub = renderToStaticMarkup(<SettingsHub onOpen={noop} />)
    expect(hub).toContain('첫 화면 구성')
    expect(hub).toContain('요약 먼저, 자세히')
    expect(hub.indexOf('첫 화면 구성')).toBeGreaterThan(hub.indexOf('상단 색상'))
    expect(hub.indexOf('첫 화면 구성')).toBeLessThan(hub.indexOf('캘린더 설정'))
  })

  it('deep-links to the page', () => {
    expect(parseSettingsPage('homeLayout')).toBe('homeLayout')
    expect(SETTINGS_PAGE_TITLES.homeLayout).toBe('첫 화면 구성')
  })

  it('no longer has the 연간 합계 표시 switch in 캘린더 설정', () => {
    const html = renderToStaticMarkup(<SettingsCalendarPage onBack={noop} />)
    expect(html).toContain('캘린더 시작 요일')
    expect(html).not.toContain('연간 합계')
  })
})

describe('첫 화면 구성 page', () => {
  it('shows the preview, layout cards, order, presets, eight switches and reset', () => {
    const html = page()
    expect(html).toContain('배치와 보이는 항목을 고르면 미리보기에 바로 보여요.')
    expect(html).toContain('aria-label="첫 화면 미리보기, 요약 먼저, 자세히"')
    // The preview is the real main column, inert and hidden from screen readers.
    expect(html).toMatch(/inert=""[^>]*aria-hidden="true"|aria-hidden="true"[^>]*inert=""/)
    expect(html).toContain('aria-label="이번 달 요약"')
    // Layout cards (radio), 요약 먼저 chosen.
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>.*?요약 먼저/)
    expect(html).toContain('달력 먼저')
    expect(html).toContain('주간 달력')
    expect(html).not.toContain('직접 배치:')
    // Order rows with arrow buttons; the first cannot go up, the last cannot go down.
    expect(html).toContain('1번째 요약, 위로 옮기기')
    expect(html).toContain('3번째 선택한 날 목록, 아래로 옮기기')
    expect(html.indexOf('수입·지출·합계와 남은 예산')).toBeLessThan(html.indexOf('결제수단 칩과 함께 움직여요'))
    expect(html.indexOf('결제수단 칩과 함께 움직여요')).toBeLessThan(html.indexOf('고른 날의 내역'))
    // Presets: 자세히 chosen.
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>자세히</)
    expect(html).not.toContain('직접 구성:')
    // Eight switches, all on.
    expect(count(html, 'role="switch"')).toBe(8)
    expect(count(html, 'role="switch" aria-checked="true"')).toBe(8)
    for (const label of ['수입', '지출', '월간 합계', '연간 합계', '남은 예산 막대', '결제수단 칩', '날짜별 금액', '지출 원']) {
      expect(html).toContain(`aria-label="${label}"`)
    }
    expect(html).toContain('처음 상태로 되돌리기')
    expect(html).toContain('요약 먼저, 자세히로 돌아가요.')
  })

  it('marks 직접 배치 and 직접 구성 with the base preset', () => {
    const html = view({
      homeLayout: 'custom',
      homeBlockOrder: ['dayList', 'calendar', 'summary'],
      ...homeVisibilityPrefs({ ...ALL_VISIBLE, income: false }),
    })
    expect(html).toContain('직접 배치: 아래 순서를 직접 바꿨어요. 카드를 고르면 그 배치로 돌아가요.')
    expect(html).not.toMatch(/role="radio" aria-checked="true"[^>]*>.*?요약 먼저/)
    expect(html).toContain('1번째 선택한 날 목록, 위로 옮기기')
    expect(html).toContain('직접 구성: 자세히에서 1개를 바꿨어요')
    expect(html).toContain('자세히로 되돌리기')
    expect(html).toContain('aria-label="첫 화면 미리보기, 직접 배치, 직접 구성"')
  })

  it('uses the preset tapped last as the base, and shows the chosen template', () => {
    const html = view({
      homeLayout: 'calendarFirst',
      homeLastPreset: 'simple',
      ...homeVisibilityPrefs({ ...PRESET_VISIBILITY.simple, income: true }),
    })
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>.*?달력 먼저/)
    expect(html).toContain('직접 구성: 간단에서 1개를 바꿨어요')
    expect(html).toContain('간단으로 되돌리기')
    expect(html.indexOf('결제수단 칩과 함께 움직여요')).toBeLessThan(html.indexOf('수입·지출·합계와 남은 예산'))
    expect(view({ homeLayout: 'weekly', ...homeVisibilityPrefs(PRESET_VISIBILITY.normal) })).toMatch(
      /role="radio" aria-checked="true"[^>]*>보통</,
    )
  })

  it('keeps the last summary figure on (its switch is disabled)', () => {
    const html = view(homeVisibilityPrefs({ ...ALL_VISIBLE, income: false, monthlyTotal: false, yearlyTotal: false }))
    expect(html).toMatch(/aria-checked="true" aria-label="지출"[^>]*disabled=""/)
    expect(html).not.toMatch(/aria-label="수입"[^>]*disabled=""/)
  })
})

describe('main column order (HomeColumn)', () => {
  const column = (order: HomeBlock[], visibility = ALL_VISIBLE, weekly = false, includesDayList = true) =>
    renderToStaticMarkup(
      <main>
        <HomeColumn
          order={order}
          visibility={visibility}
          weekly={weekly}
          weekExpanded={false}
          includesDayList={includesDayList}
          topBar={<header>TOP</header>}
        />
      </main>,
    )

  it('puts the summary in the panel when it is first', () => {
    const html = column(['summary', 'calendar', 'dayList'])
    expect(html).toContain('data-summary="true"')
    expect(html).not.toContain('data-block="summary"')
    expect(html.indexOf('TOP')).toBeLessThan(html.indexOf('이번 달 요약'))
    expect(html.indexOf('이번 달 요약')).toBeLessThan(html.indexOf('aria-label="달력"'))
    expect(html.indexOf('aria-label="달력"')).toBeLessThan(html.indexOf('선택한 날짜의 내역'))
  })

  it('draws a summary away from the top as a band in the header colors', () => {
    const html = column(['calendar', 'summary', 'dayList'])
    expect(html).not.toContain('data-summary="true"')
    expect(html).toMatch(/data-block="summary" style="--p-bg:[^"]+"/)
    expect(html.indexOf('aria-label="달력"')).toBeLessThan(html.indexOf('이번 달 요약'))
    expect(html.indexOf('이번 달 요약')).toBeLessThan(html.indexOf('선택한 날짜의 내역'))
  })

  it('follows every custom order and leaves the day list out on desktop', () => {
    const html = column(['dayList', 'calendar', 'summary'])
    expect(html.indexOf('선택한 날짜의 내역')).toBeLessThan(html.indexOf('aria-label="달력"'))
    expect(html.indexOf('aria-label="달력"')).toBeLessThan(html.indexOf('이번 달 요약'))
    expect(column(['summary', 'calendar', 'dayList'], ALL_VISIBLE, false, false)).not.toContain('선택한 날짜의 내역')
  })

  it('folds the calendar to one week in 주간 달력', () => {
    const month = column(['summary', 'calendar', 'dayList'])
    const week = column(['summary', 'calendar', 'dayList'], ALL_VISIBLE, true)
    expect(week).toContain('한 달 보기')
    expect(week).toContain('aria-label="이전 주"')
    expect(count(week, 'aria-pressed=')).toBe(7)
    expect(count(month, 'aria-pressed=')).toBeGreaterThanOrEqual(28)
    expect(month).not.toContain('한 달 보기')
  })
})

describe('summary figures and calendar details', () => {
  it('lays figures out by count', () => {
    const four = renderToStaticMarkup(<Dashboard visibility={ALL_VISIBLE} />)
    expect(four).toContain('data-count="4"')
    // 2×2 reading order: 수입, 월간 합계, 지출, 연간 합계.
    expect(four.indexOf('월간 합계')).toBeLessThan(four.indexOf('>지출<'))
    const three = renderToStaticMarkup(<Dashboard visibility={{ ...ALL_VISIBLE, yearlyTotal: false }} />)
    expect(three).toContain('data-count="3"')
    expect(three.indexOf('>지출<')).toBeLessThan(three.indexOf('월간 합계'))
    expect(three).toContain('data-align="center"')
    const two = renderToStaticMarkup(<Dashboard visibility={{ ...PRESET_VISIBILITY.simple, monthlyTotal: true }} />)
    expect(two).toContain('data-count="2"')
    const one = renderToStaticMarkup(<Dashboard visibility={PRESET_VISIBILITY.simple} detached />)
    expect(one).toContain('data-count="1"')
    expect(one).toContain('data-detached="true"')
    expect(one).not.toContain('수입')
  })

  it('shows the budget line and bar only while the budget bar is on', () => {
    const on = renderToStaticMarkup(<Dashboard visibility={ALL_VISIBLE} />)
    expect(on).toContain('남은 예산')
    expect(on).toContain('role="progressbar"')
    const off = renderToStaticMarkup(<Dashboard visibility={{ ...ALL_VISIBLE, budgetBar: false }} />)
    expect(off).not.toContain('예산')
  })

  it('turns calendar amounts and circles off', () => {
    const both = renderToStaticMarkup(<Calendar />)
    expect(both).toContain('data-amounts="true"')
    expect(both).toContain('data-circles="true"')
    const none = renderToStaticMarkup(<Calendar showAmounts={false} showSpendCircles={false} />)
    expect(none).not.toContain('data-amounts')
    expect(none).not.toContain('data-circles')
  })

  it('reads the stored switches when no visibility is passed (all on by default)', () => {
    expect(renderToStaticMarkup(<Dashboard />)).toContain('data-count="4"')
  })
})
