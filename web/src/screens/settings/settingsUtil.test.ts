/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  fromBackupJson,
  makeDate,
  toBackupJson,
  type BackupSettings,
  type PaymentGroup,
  type PaymentSource,
} from '../../domain'
import { makeTx } from '../../domain/testUtils'
import {
  backupContentsLine,
  budgetPeriodText,
  liveGroupIdOf,
  formatAmountInput,
  formatInviteExpiry,
  isInviteExpired,
  missingQuickAddNames,
  moveItem,
  parseAmountInput,
  parseSettingsPage,
  paymentSourceUsage,
  prefsFromBackupSettings,
  recurringDayLabel,
  recurringTemplates,
  reorderUpdates,
  reorderWithinSection,
  SETTINGS_PAGE_TITLES,
  sourceSections,
} from './settingsUtil'

const source = (name: string, deleted = false): PaymentSource => ({
  id: name,
  name,
  colorHex: '#FF6B6B',
  sortOrder: 0,
  deleted,
  clientUpdatedMs: 1,
})

describe('settings helpers', () => {
  it('parses deep-link pages', () => {
    expect(parseSettingsPage('paymentSources')).toBe('paymentSources')
    expect(parseSettingsPage('groups')).toBe('groups')
    expect(SETTINGS_PAGE_TITLES.groups).toBe('그룹 관리')
    expect(SETTINGS_PAGE_TITLES.paymentSources).toBe('분류 관리')
    expect(parseSettingsPage('nope')).toBeNull()
    expect(parseSettingsPage(undefined)).toBeNull()
  })

  it('formats and parses amount input', () => {
    expect(formatAmountInput('1234567')).toBe('1,234,567')
    expect(formatAmountInput('1,2a3')).toBe('123')
    expect(formatAmountInput('000')).toBe('0')
    expect(formatAmountInput('')).toBe('')
    expect(parseAmountInput('1,000,000')).toBe(1_000_000)
    expect(parseAmountInput('')).toBe(0)
  })

  it('lists quick-add names that are not used by live sources', () => {
    expect(missingQuickAddNames([source(' 신용카드 '), source('현금', true)])).toEqual(['체크카드', '현금'])
    expect(missingQuickAddNames([source('신용카드'), source('체크카드'), source('현금')])).toEqual([])
    expect(missingQuickAddNames([])).toEqual(['신용카드', '체크카드', '현금'])
    // Other names (added manually with + 추가) do not hide any quick-add button.
    expect(missingQuickAddNames([source('아빠카드'), source('내카드')])).toEqual(['신용카드', '체크카드', '현금'])
  })

  it('moves items and reports changed sort orders', () => {
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    const items = [
      { id: 'a', sortOrder: 0 },
      { id: 'b', sortOrder: 1 },
      { id: 'c', sortOrder: 5 },
    ]
    expect(reorderUpdates(items, 0, 1)).toEqual([
      { id: 'b', sortOrder: 0 },
      { id: 'a', sortOrder: 1 },
      { id: 'c', sortOrder: 2 },
    ])
  })

  it('lists active recurring templates by day of month', () => {
    const late = makeTx({ occurredOn: '2026-11-28', isRecurring: true })
    const early = makeTx({ occurredOn: '2026-12-03', isRecurring: true })
    const applied = makeTx({ occurredOn: '2026-12-01', isRecurring: true, isAppliedRecurring: true })
    const deleted = makeTx({ occurredOn: '2026-12-01', isRecurring: true, deleted: true })
    const plain = makeTx({ occurredOn: '2026-12-01' })
    expect(recurringTemplates([late, applied, early, deleted, plain])).toEqual([early, late])
    expect(recurringDayLabel(late)).toBe('매월 28일')
  })

  it('counts live transactions per payment source', () => {
    const counts = paymentSourceUsage([
      makeTx({ paymentSourceId: 'ABC' }),
      makeTx({ paymentSourceId: 'abc' }),
      makeTx({ paymentSourceId: 'abc', deleted: true }),
      makeTx({ paymentSourceId: null }),
    ])
    expect(counts.get('abc')).toBe(2)
    expect(counts.size).toBe(1)
  })

  it('formats invite expiry (Asia/Seoul in tests) and tolerates bad values', () => {
    expect(formatInviteExpiry('2026-12-14T03:00:00.123+00:00')).toBe('2026.12.14 12:00까지')
    expect(formatInviteExpiry('garbage')).toBeNull()
    expect(formatInviteExpiry(null)).toBeNull()
    expect(isInviteExpired('2026-12-14T03:00:00Z', Date.UTC(2026, 11, 15))).toBe(true)
    expect(isInviteExpired('2026-12-14T03:00:00Z', Date.UTC(2026, 11, 13))).toBe(false)
    expect(isInviteExpired(null, 0)).toBe(false)
  })

  it('maps backup settings to device prefs', () => {
    expect(prefsFromBackupSettings(null)).toEqual({})
    expect(
      prefsFromBackupSettings({
        theme: 'Pink',
        notificationsEnabled: true,
        notificationTime: '2026-12-01T12:00:00Z',
        fontName: '명조체',
        calendarStartWeekday: 2,
        showYearlyTotal: false,
      }),
    ).toEqual({ theme: 'Pink', fontStyle: 'serif', calendarStartWeekday: 2, showYearlyTotal: false })
    expect(
      prefsFromBackupSettings({
        theme: 'Weird',
        notificationsEnabled: false,
        notificationTime: '2026-12-01T12:00:00Z',
        fontName: '?',
        calendarStartWeekday: 1,
        showYearlyTotal: true,
      }),
    ).toEqual({ fontStyle: 'dongle', calendarStartWeekday: 1, showYearlyTotal: true })
  })

  it('restores 첫 화면 구성 from an iOS backup settings block (BudgetViewModel.BackupSettings)', () => {
    const empty = { transactions: [], categories: [], savingsAccounts: [], paymentSources: [], monthlyConfigs: [] }
    const base = JSON.parse(toBackupJson(empty)) as Record<string, unknown>
    const ios = {
      theme: 'System',
      notificationsEnabled: false,
      notificationTime: '2026-12-01T12:00:00Z',
      fontName: '시스템 폰트',
      calendarStartWeekday: 1,
      showYearlyTotal: false,
      homeLayout: 'custom',
      homeBlockOrder: 'calendar,dayList,summary',
      homeShowIncome: false,
      homeShowExpense: true,
      homeShowMonthlyTotal: true,
      homeShowBudgetBar: false,
      homeShowSourceChips: false,
      homeShowDayAmounts: true,
      homeShowSpendCircles: false,
      homeLastPreset: 'simple',
    }
    const parsed = fromBackupJson(JSON.stringify({ ...base, settings: ios }))
    expect(parsed.settings).toMatchObject(ios)
    expect(prefsFromBackupSettings(parsed.settings)).toMatchObject({
      showYearlyTotal: false,
      homeLayout: 'custom',
      homeBlockOrder: ['calendar', 'dayList', 'summary'],
      homeShowIncome: false,
      homeShowExpense: true,
      homeShowMonthlyTotal: true,
      homeShowBudgetBar: false,
      homeShowSourceChips: false,
      homeShowDayAmounts: true,
      homeShowSpendCircles: false,
      homeLastPreset: 'simple',
    })

    // Older files (no home keys): this device keeps its own 첫 화면 구성.
    const old = Object.fromEntries(Object.entries(ios).filter(([key]) => !key.startsWith('home'))) as unknown as BackupSettings
    const oldPrefs = prefsFromBackupSettings(fromBackupJson(JSON.stringify({ ...base, settings: old })).settings)
    expect(Object.keys(oldPrefs).filter((k) => k.startsWith('home'))).toEqual([])
    expect(oldPrefs.showYearlyTotal).toBe(false)

    // Unknown or wrongly typed values are ignored, each on its own.
    const odd = fromBackupJson(
      JSON.stringify({
        ...base,
        settings: {
          ...old,
          homeLayout: 'grid',
          homeBlockOrder: 'summary,summary,calendar',
          homeShowIncome: 'no',
          homeShowExpense: 0,
          homeShowBudgetBar: false,
          homeLastPreset: 'custom',
        },
      }),
    )
    expect(odd.settings && 'homeShowIncome' in odd.settings).toBe(false)
    expect(odd.settings && 'homeShowExpense' in odd.settings).toBe(false)
    const oddPrefs = prefsFromBackupSettings(odd.settings)
    expect(Object.keys(oddPrefs).filter((k) => k.startsWith('home'))).toEqual(['homeShowBudgetBar'])
    expect(oddPrefs.homeShowBudgetBar).toBe(false)
    for (const layout of ['summaryFirst', 'calendarFirst', 'weekly', 'custom'] as const) {
      expect(prefsFromBackupSettings({ ...old, homeLayout: layout }).homeLayout).toBe(layout)
    }
  })

  it('leaves device settings out of the web backup file', () => {
    const source = readFileSync(new URL('./SettingsBackupGroup.tsx', import.meta.url), 'utf8')
    const call = /toBackupJson\(\{[^}]*\}\)/.exec(source)?.[0] ?? ''
    expect(call).toContain('transactions: s.transactions')
    expect(call).not.toMatch(/(^|[^A-Za-z])settings\s*:/m)
    expect(call).not.toMatch(/prefs/)
  })

  it('summarizes backup contents', () => {
    expect(backupContentsLine({ transactions: 1234, categories: 2, paymentSources: 0, savingsAccounts: 1 })).toBe(
      '내역 1,234건 · 카테고리 2개 · 저축 계좌 1개',
    )
    expect(
      backupContentsLine({ transactions: 3, categories: 0, paymentSources: 4, savingsAccounts: 0, paymentGroups: 2 }),
    ).toBe('내역 3건 · 그룹 2개 · 분류 4개')
  })
})

const group = (id: string, name: string, sortOrder: number, deleted = false): PaymentGroup => ({
  id,
  name,
  colorHex: '#FF6B6B',
  sortOrder,
  defaultBudget: 0,
  deleted,
  clientUpdatedMs: 1,
})
const inGroup = (id: string, groupId: string | null): PaymentSource => ({ ...source(id), groupId })

describe('group helpers', () => {
  const g1 = group('g1', '주석', 0)
  const g2 = group('g2', '예주', 1)
  const gone = group('gx', '삭제됨', 2, true)

  it('reads the live group of a source (missing / deleted group = none)', () => {
    expect(liveGroupIdOf(inGroup('a', 'G1'), [g1])).toBe('g1')
    expect(liveGroupIdOf(inGroup('a', 'gx'), [g1, gone])).toBeNull()
    expect(liveGroupIdOf(inGroup('a', 'zz'), [g1])).toBeNull()
    expect(liveGroupIdOf(source('a'), [g1])).toBeNull()
  })

  it('splits sources into group sections plus "그룹 없음"', () => {
    const sources = [inGroup('a', 'g1'), inGroup('b', 'g1'), inGroup('c', 'gx'), source('d')]
    const sections = sourceSections(sources, [g1, g2])
    expect(sections.map((s) => [s.group?.name ?? null, s.sources.map((p) => p.id)])).toEqual([
      ['주석', ['a', 'b']],
      ['예주', []],
      [null, ['c', 'd']],
    ])
    // No ungrouped sources → no "그룹 없음" section; no groups → one untitled section.
    expect(sourceSections([inGroup('a', 'g1')], [g1]).length).toBe(1)
    expect(sourceSections([source('a')], []).map((s) => s.group)).toEqual([null])
  })

  it('reorders within a section and keeps the other slots of the global order', () => {
    const ordered = ['a', 'b', 'c', 'd', 'e']
    expect(reorderWithinSection(ordered, ['b', 'd'], 1, -1)).toEqual(['a', 'd', 'c', 'b', 'e'])
    expect(reorderWithinSection(ordered, ['a', 'b'], 0, 1)).toEqual(['b', 'a', 'c', 'd', 'e'])
    expect(reorderWithinSection(ordered, ['a', 'b'], 0, -1)).toEqual(ordered)
  })

  it('formats the budget period for both bases', () => {
    expect(budgetPeriodText(makeDate(2026, 12, 7), 'salary', 25)).toBe('11월 25일 ~ 12월 24일')
    expect(budgetPeriodText(makeDate(2026, 12, 7), 'calendar', 25)).toBe('12월 1일 ~ 12월 31일')
    expect(budgetPeriodText(makeDate(2027, 2, 10), 'calendar', 25)).toBe('2월 1일 ~ 2월 28일')
  })
})
