import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dashboard } from '../../components/Dashboard'
import { appStore } from '../../data/appStore'
import { makeDate } from '../../domain'
import { makeGroup, makeGroupBudget, makeSource, makeTx } from '../../domain/testUtils'
import { SettingsBudgetPage } from './SettingsBudgetPage'
import { GroupEditor } from './SettingsGroupsPage'
import { SettingsHub } from './SettingsHub'
import { SettingsSheet } from './SettingsSheet'
import { parseSettingsPage, SETTINGS_PAGE_TITLES } from './settingsUtil'

const G1 = '99999999-0000-4000-8000-000000000001'
const G2 = '99999999-0000-4000-8000-000000000002'
const A = 'aaaaaaaa-0000-4000-8000-000000000001'
const B = 'bbbbbbbb-0000-4000-8000-000000000002'
const noop = () => undefined
const initial = appStore.getState()

// Server rendering reads the store's initial state; point it at the live state so a test can set data.
beforeEach(() => {
  vi.spyOn(appStore, 'getInitialState').mockImplementation(() => appStore.getState())
})

afterEach(() => {
  vi.restoreAllMocks()
  appStore.setState(initial, true)
})

const withGroups = () =>
  appStore.setState({
    currentDate: makeDate(2026, 12, 10),
    paymentGroups: [makeGroup(G2, { name: '예주', sortOrder: 1, defaultBudget: 1_000_000 }), makeGroup(G1, { name: '주석', defaultBudget: 500_000 })],
    groupBudgets: [],
    householdSettings: [{ key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 }],
    // The old separate total (1,000,000) stays saved but is not used while groups exist.
    monthlyConfigs: [{ yearMonth: '2026-12', budget: 1_000_000, salaryDay: 25, deleted: false, clientUpdatedMs: 1 }],
    paymentSources: [makeSource(A, { name: '주석카드', groupId: G1 }), makeSource(B, { name: '예주카드', groupId: G2 })],
    transactions: [
      makeTx({ occurredOn: '2026-12-03', amount: 300_000, paymentSourceId: A }),
      makeTx({ occurredOn: '2026-12-04', amount: 800_000, paymentSourceId: B }),
    ],
  })

const page = () => renderToStaticMarkup(<SettingsBudgetPage onBack={noop} />)

describe('예산 관리 page', () => {
  it('is a settings page with a hub row under 관리 (the old 재정 목표 card is gone from the hub)', () => {
    expect(parseSettingsPage('budget')).toBe('budget')
    expect(SETTINGS_PAGE_TITLES.budget).toBe('예산 관리')
    const hub = renderToStaticMarkup(<SettingsHub onOpen={noop} />)
    expect(hub).toContain('예산 관리')
    expect(hub).not.toContain('재정 목표')
    expect(hub).not.toContain('예산 기간 기준')
    expect(hub.indexOf('예산 관리')).toBeGreaterThan(hub.indexOf('저축 관리'))
    expect(hub.indexOf('예산 관리')).toBeLessThan(hub.indexOf('계정 및 가족 공유'))
    expect(renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page: 'budget' }} close={noop} />)).toContain('예산 기간 기준')
  })

  it('without groups: 기간 기준, 월급날 and the one 전체 월 예산 input as before', () => {
    appStore.setState({ currentDate: makeDate(2026, 12, 10) })
    const html = page()
    expect(html).toContain('12월 재정 목표')
    expect(html).toContain('예산 기간 기준')
    expect(html).toContain('가족 모두에게 적용돼요')
    expect(html).toContain('aria-label="전체 월 예산"')
    expect(html).toContain('value="1,000,000"')
    expect(html).toContain('기준 월급날')
    expect(html).not.toContain('그룹별 예산')
    expect(html).not.toContain('그룹 없는 지출')
  })

  it('with groups: each group (tab order), 그룹 없는 지출 and the read-only 전체 예산; no 전체 월 예산 input', () => {
    withGroups()
    appStore.setState({
      groupBudgets: [makeGroupBudget(G1, '2026-12', 300_000)],
      householdSettings: [
        { key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 },
        { key: 'ungrouped_budget', value: '200000', deleted: false, clientUpdatedMs: 1 },
      ],
    })
    const html = page()
    expect(html).toContain('12월 예산 기간')
    expect(html).not.toContain('aria-label="전체 월 예산"')
    // 월급날 is disabled with the calendar basis.
    expect(html).toMatch(/<select[^>]*aria-label="기준 월급날"[^>]*disabled=""|<select[^>]*disabled=""[^>]*aria-label="기준 월급날"/)
    expect(html).toContain('12월 그룹별 예산')
    expect(html.indexOf('주석')).toBeLessThan(html.indexOf('예주'))
    expect(html).toContain('aria-label="주석 기본 월 예산"')
    expect(html).toContain('value="500,000"')
    // 주석 has a December override → its "12월만" field and 기본값 사용; 예주 offers "12월만 다르게 정하기".
    expect(html).toContain('aria-label="주석 12월 예산"')
    expect(html).toContain('value="300,000"')
    expect(html).toContain('기본값 사용')
    expect(html).toContain('12월만 다르게 정하기')
    expect(html).not.toContain('aria-label="예주 12월 예산"')
    expect(html).toContain('그룹 없는 지출')
    expect(html).toContain('value="200,000"')
    expect(html).toContain('그룹에 넣지 않은 분류와 미지정 내역이에요.')
    // 300,000 + 1,000,000 + 200,000
    expect(html).toMatch(/data-testid="budget-total".*12월 전체 예산.*1,500,000원/)
    expect(html).toContain('전체 예산은 그룹별 예산을 더한 값이에요.')
    const hub = renderToStaticMarkup(<SettingsHub onOpen={noop} />)
    expect(hub).toContain('12월 1,500,000원')
  })

  it('with groups and every budget 0: 전체 예산 reads 예산 없음', () => {
    withGroups()
    appStore.setState({ paymentGroups: [makeGroup(G1, { name: '주석' })] })
    expect(page()).toMatch(/data-testid="budget-total".*예산 없음/)
  })
})

describe('그룹 편집', () => {
  it('has no budget field (budgets live in 예산 관리)', () => {
    withGroups()
    const group = appStore.getState().paymentGroups[1]
    const html = renderToStaticMarkup(
      <GroupEditor group={group} groups={appStore.getState().paymentGroups} sources={appStore.getState().paymentSources} defaultColor="#FF6B6B" onClose={noop} />,
    )
    expect(html).toContain('그룹 수정')
    expect(html).toContain('소속 분류')
    expect(html).not.toContain('예산')
  })
})

describe('전체 tab budget bar', () => {
  it("user example: 1,500,000 budget, 1,100,000 used → 400,000 left, not over (old 1,000,000 total ignored)", () => {
    withGroups()
    const html = renderToStaticMarkup(<Dashboard />)
    expect(html).toContain('남은 예산')
    expect(html).toContain('400,000원')
    expect(html).not.toContain('더 썼어요')
    expect(html).toContain('aria-valuenow="73"')
  })

  it('a group tab keeps its own budget', () => {
    withGroups()
    appStore.setState({ selectedGroupKey: G2 })
    const html = renderToStaticMarkup(<Dashboard />)
    expect(html).toContain('예주 예산 80% 사용')
    expect(html).toContain('200,000원')
  })

  it('without groups the month config budget is used as before', () => {
    appStore.setState({
      currentDate: makeDate(2026, 12, 10),
      householdSettings: [{ key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 }],
      transactions: [makeTx({ occurredOn: '2026-12-03', amount: 1_100_000 })],
    })
    const html = renderToStaticMarkup(<Dashboard />)
    expect(html).toContain('예산보다')
    expect(html).toContain('100,000원')
  })
})
