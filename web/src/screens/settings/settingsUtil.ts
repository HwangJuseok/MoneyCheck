// Pure helpers for the settings screens (tested in settingsUtil.test.ts).

import {
  APP_THEMES,
  formatNumber,
  parseDayKey,
  type AppTheme,
  type BackupSettings,
  type PaymentSource,
  type Transaction,
} from '../../domain'
import { fontStyleFromIOS, type Prefs } from '../../data/prefs'

export const SETTINGS_PAGES = [
  'theme',
  'font',
  'calendar',
  'categories',
  'paymentSources',
  'recurring',
  'savings',
  'account',
] as const
export type SettingsPage = (typeof SETTINGS_PAGES)[number]

export const SETTINGS_PAGE_TITLES: Record<SettingsPage, string> = {
  theme: '테마 설정',
  font: '글자 스타일',
  calendar: '캘린더 설정',
  categories: '카테고리 관리',
  paymentSources: '결제수단 관리',
  recurring: '반복 관리',
  savings: '저축 관리',
  account: '계정 및 가족 공유',
}

/** `{kind:'settings', page}` deep link → page, or null for the hub / unknown values. */
export function parseSettingsPage(page: string | undefined): SettingsPage | null {
  return page && (SETTINGS_PAGES as readonly string[]).includes(page) ? (page as SettingsPage) : null
}

/** Amount text field: keeps digits only and groups them ("1234567" → "1,234,567"; "" stays ""). */
export function formatAmountInput(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 15)
  return digits ? formatNumber(Number(digits)) : ''
}

export function parseAmountInput(text: string): number {
  const digits = text.replace(/\D/g, '')
  return digits ? Number(digits) : 0
}

/** Quick-add names (contract §2) that no live payment source uses yet. */
export const QUICK_ADD_NAMES = ['신용카드', '체크카드', '현금'] as const

export function missingQuickAddNames(sources: readonly PaymentSource[]): string[] {
  const existing = new Set(sources.filter((s) => !s.deleted).map((s) => s.name.trim()))
  return QUICK_ADD_NAMES.filter((name) => !existing.has(name))
}

/** Moves the item at `index` by `delta` (-1 up, +1 down). Out-of-range moves return a copy unchanged. */
export function moveItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const next = [...items]
  const target = index + delta
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return next
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

/** New sortOrder (= position) for every item whose order changes after the move. */
export function reorderUpdates(
  items: readonly { id: string; sortOrder: number }[],
  index: number,
  delta: number,
): { id: string; sortOrder: number }[] {
  return moveItem(items, index, delta)
    .map((item, position) => ({ id: item.id, sortOrder: position, changed: item.sortOrder !== position }))
    .filter((u) => u.changed)
    .map(({ id, sortOrder }) => ({ id, sortOrder }))
}

/** Active recurring templates (contract §4), by day of month, then date. */
export function recurringTemplates(transactions: readonly Transaction[]): Transaction[] {
  return transactions
    .filter((t) => t.isRecurring && !t.isAppliedRecurring && !t.deleted)
    .sort((a, b) => {
      const dayA = Number(a.occurredOn.slice(8, 10))
      const dayB = Number(b.occurredOn.slice(8, 10))
      return dayA - dayB || a.occurredOn.localeCompare(b.occurredOn)
    })
}

export function recurringDayLabel(tx: Transaction): string {
  return `매월 ${parseDayKey(tx.occurredOn).getDate()}일`
}

/** Live transactions per lowercase payment source id. */
export function paymentSourceUsage(transactions: readonly Transaction[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const t of transactions) {
    if (t.deleted || !t.paymentSourceId) continue
    const key = t.paymentSourceId.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** invite_expires_at (display only, contract §5) → "2026.12.14 12:00까지"; null when missing or unparsable. */
export function formatInviteExpiry(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}까지`
}

export function isInviteExpired(value: string | null, nowMs: number): boolean {
  if (!value) return false
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) && ms <= nowMs
}

/** Device-local prefs carried by an iOS / web backup settings block (notifications are iOS-only). */
export function prefsFromBackupSettings(settings: BackupSettings | null): Partial<Prefs> {
  if (!settings) return {}
  const prefs: Partial<Prefs> = {
    fontStyle: fontStyleFromIOS(settings.fontName),
    calendarStartWeekday: settings.calendarStartWeekday === 2 ? 2 : 1,
    showYearlyTotal: settings.showYearlyTotal,
  }
  if ((APP_THEMES as readonly string[]).includes(settings.theme)) prefs.theme = settings.theme as AppTheme
  return prefs
}

/** "1건" style count line for the restore confirmation. */
export function backupContentsLine(counts: {
  transactions: number
  categories: number
  paymentSources: number
  savingsAccounts: number
}): string {
  const parts = [`내역 ${formatNumber(counts.transactions)}건`]
  if (counts.categories) parts.push(`카테고리 ${counts.categories}개`)
  if (counts.paymentSources) parts.push(`결제수단 ${counts.paymentSources}개`)
  if (counts.savingsAccounts) parts.push(`저축 계좌 ${counts.savingsAccounts}개`)
  return parts.join(' · ')
}
