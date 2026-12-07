import { describe, expect, it } from 'vitest'
import type { PaymentSource } from '../../domain'
import { makeTx } from '../../domain/testUtils'
import {
  backupContentsLine,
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
    ).toEqual({ fontStyle: 'system', calendarStartWeekday: 1, showYearlyTotal: true })
  })

  it('summarizes backup contents', () => {
    expect(backupContentsLine({ transactions: 1234, categories: 2, paymentSources: 0, savingsAccounts: 1 })).toBe(
      '내역 1,234건 · 카테고리 2개 · 저축 계좌 1개',
    )
  })
})
