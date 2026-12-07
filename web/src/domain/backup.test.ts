import { describe, expect, it } from 'vitest'
import type { BackupState } from './backup'
import { BackupParseError, fromBackupJson, toBackupJson } from './backup'
import { makeTx } from './testUtils'

const NOW = 1_800_000_000_000

// Shape produced by the current iOS app (JSONEncoder .iso8601, uppercase UUIDs, Asia/Seoul device).
const OLD_IOS_BACKUP = JSON.stringify({
  transactions: [
    {
      id: 'E621E1F8-C36C-495A-93FC-0C247A3E6E5F',
      date: '2026-09-17T05:30:00Z',
      type: '지출',
      amount: 12000,
      category: '식비',
      memo: '점심',
      isRecurring: false,
      isAppliedRecurring: false,
    },
    {
      // very old file: no isAppliedRecurring
      id: '0B5E9D0F-1234-4ABC-8DEF-000000000001',
      date: '2026-08-31T15:00:00Z', // Sep 1 00:00 in Korea
      type: '고정 지출',
      amount: 55000.5,
      category: '구독비',
      memo: '',
      isRecurring: true,
    },
    {
      id: '0B5E9D0F-1234-4ABC-8DEF-000000000002',
      date: '2026-09-01T00:00:00Z',
      type: '이상한타입',
      amount: 1,
      category: '식비',
      memo: '',
      isRecurring: false,
    },
  ],
  categories: [{ name: '커피', iconName: 'cup.and.saucer.fill', kind: '지출' }],
  savingsAccounts: [
    { name: '청년적금', kind: '적금', amount: 3000000 },
    { name: '잘못된', kind: '모름', amount: 1 },
  ],
  settings: {
    theme: 'Pink',
    notificationsEnabled: true,
    notificationTime: '2026-09-16T12:00:00Z',
    fontName: '시스템 폰트',
    calendarStartWeekday: 2,
    showYearlyTotal: false,
  },
  monthlyConfigs: [{ yearMonth: '2026-09', salaryDay: '2026-09-24T15:00:00Z', budget: 1500000 }],
})

describe('backup', () => {
  it('parses an old iOS backup without the new fields', () => {
    const data = fromBackupJson(OLD_IOS_BACKUP, { householdId: 'H1', nowMs: NOW })
    expect(data.transactions).toHaveLength(2)
    expect(data.transactions[0]).toEqual({
      id: 'e621e1f8-c36c-495a-93fc-0c247a3e6e5f',
      householdId: 'h1',
      occurredOn: '2026-09-17',
      type: '지출',
      amount: 12000,
      category: '식비',
      memo: '점심',
      paymentSourceId: null,
      isRecurring: false,
      isAppliedRecurring: false,
      recurringSeriesId: null,
      deleted: false,
      clientUpdatedMs: NOW,
    })
    expect(data.transactions[1]).toMatchObject({ occurredOn: '2026-09-01', isAppliedRecurring: false, amount: 55000.5 })
    expect(data.categories).toHaveLength(1)
    expect(data.categories[0]).toMatchObject({ name: '커피', kind: '지출', colorHex: null, sortOrder: 0 })
    expect(data.categories[0].id).toMatch(/^[0-9a-f-]{36}$/)
    expect(data.savingsAccounts.map((s) => s.name)).toEqual(['청년적금'])
    // Old files have no savings account id: a fresh one is generated.
    expect(data.savingsAccounts[0].id).toMatch(/^[0-9a-f-]{36}$/)
    expect(data.paymentSources).toEqual([])
    expect(data.monthlyConfigs).toEqual([
      { yearMonth: '2026-09', salaryDay: 25, budget: 1500000, deleted: false, clientUpdatedMs: NOW },
    ])
    expect(data.settings).toMatchObject({ theme: 'Pink', calendarStartWeekday: 2, showYearlyTotal: false })
  })

  it('reads a savings account id (lowercased) when present', () => {
    const data = fromBackupJson(
      JSON.stringify({
        transactions: [],
        categories: [],
        savingsAccounts: [
          { id: 'CCCCCCCC-0000-4000-8000-00000000000C', name: '적금', kind: '적금', amount: 10 },
          { id: '', name: '비상금', kind: '비상금', amount: 5 },
        ],
      }),
      { nowMs: NOW },
    )
    expect(data.savingsAccounts[0].id).toBe('cccccccc-0000-4000-8000-00000000000c')
    expect(data.savingsAccounts[1].id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('treats a missing monthlyConfigs key as null', () => {
    const data = fromBackupJson(JSON.stringify({ transactions: [], categories: [], savingsAccounts: [] }))
    expect(data.monthlyConfigs).toBeNull()
    expect(data.settings).toBeNull()
  })

  it('rejects files that iOS would reject', () => {
    expect(() => fromBackupJson('not json')).toThrow(BackupParseError)
    expect(() => fromBackupJson('{"transactions":[]}')).toThrow(BackupParseError)
    expect(() =>
      fromBackupJson(JSON.stringify({ transactions: [{ id: 'x', type: '지출' }], categories: [], savingsAccounts: [] })),
    ).toThrow(BackupParseError)
  })

  it('round trips web state', () => {
    const series = 'aaaaaaaa-0000-4000-8000-00000000000a'
    const state: BackupState = {
      transactions: [
        makeTx({ occurredOn: '2026-12-07', amount: 4500, category: 'custom:cccccccc-0000-4000-8000-00000000000c', paymentSourceId: 'bbbbbbbb-0000-4000-8000-00000000000b' }),
        makeTx({ occurredOn: '2026-12-31', type: '수입', category: '월급', isRecurring: true, recurringSeriesId: series }),
        makeTx({ occurredOn: '2026-12-01', deleted: true }),
      ],
      categories: [
        { id: 'cccccccc-0000-4000-8000-00000000000c', name: '커피', iconName: 'cup.and.saucer.fill', kind: '지출', colorHex: '#FF9F43', sortOrder: 0, deleted: false, clientUpdatedMs: 1 },
      ],
      savingsAccounts: [{ id: 's1', name: '비상금통장', kind: '비상금', amount: 100000, deleted: false, clientUpdatedMs: 1 }],
      paymentSources: [
        { id: 'bbbbbbbb-0000-4000-8000-00000000000b', name: '내카드', colorHex: '#FF6B6B', sortOrder: 2, deleted: false, clientUpdatedMs: 1 },
      ],
      monthlyConfigs: [
        { yearMonth: '2026-02', salaryDay: 31, budget: 800000, deleted: false, clientUpdatedMs: 1 },
        { yearMonth: '2026-12', salaryDay: 10, budget: 2000000, deleted: false, clientUpdatedMs: 1 },
      ],
      settings: null,
    }
    const json = toBackupJson(state)
    const raw = JSON.parse(json)
    // iOS-compatible encoding: ISO 8601 without fractional seconds, camelCase keys, no settings key when absent.
    expect(raw.transactions[0].date).toBe('2026-12-07T03:00:00Z')
    expect(raw.transactions[0].paymentSourceID).toBe('bbbbbbbb-0000-4000-8000-00000000000b')
    expect(raw.transactions[1].recurringSeriesID).toBe(series)
    expect(raw.transactions).toHaveLength(2)
    expect(raw.monthlyConfigs[0].salaryDay).toBe('2026-02-28T03:00:00Z')
    expect('settings' in raw).toBe(false)

    const back = fromBackupJson(json, { householdId: 'h', nowMs: NOW })
    const live = state.transactions.filter((t) => !t.deleted)
    expect(back.transactions).toEqual(live.map((t) => ({ ...t, clientUpdatedMs: NOW })))
    expect(back.categories).toEqual(state.categories.map((c) => ({ ...c, clientUpdatedMs: NOW })))
    expect(back.paymentSources).toEqual(state.paymentSources.map((p) => ({ ...p, clientUpdatedMs: NOW })))
    expect(raw.savingsAccounts[0].id).toBe('s1')
    expect(back.savingsAccounts).toEqual(state.savingsAccounts.map((s) => ({ ...s, clientUpdatedMs: NOW })))
    // Feb has no 31st: stored as the last day, which budgetPeriod treats the same way.
    expect(back.monthlyConfigs).toEqual([
      { yearMonth: '2026-02', salaryDay: 28, budget: 800000, deleted: false, clientUpdatedMs: NOW },
      { yearMonth: '2026-12', salaryDay: 10, budget: 2000000, deleted: false, clientUpdatedMs: NOW },
    ])
  })
})
