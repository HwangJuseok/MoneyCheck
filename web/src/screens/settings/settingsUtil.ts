// Pure helpers for the settings screens (tested in settingsUtil.test.ts).

import {
  APP_THEMES,
  BACKUP_HOME_FLAGS,
  budgetPeriod,
  daysInMonth,
  formatNumber,
  koreanMonthDay,
  makeDate,
  parseDayKey,
  type AppTheme,
  type BackupSettings,
  type BudgetPeriodBasis,
  type PaymentGroup,
  type PaymentSource,
  type Transaction,
} from '../../domain'
import { paymentsEnabled } from '../../data/payments'
import { isHeaderColor } from '../../data/headerColors'
import { HOME_LAYOUTS, parseBlockOrder, parseHomePreset, type HomeLayout } from '../../data/homeLayout'
import { parseNumberFont } from '../../data/numberFont'
import { fontStyleFromIOS, type Prefs } from '../../data/prefs'

export const SETTINGS_PAGES = [
  'theme',
  'font',
  'numberFont',
  'homeLayout',
  'calendar',
  'categories',
  'groups',
  'paymentSources',
  'recurring',
  'savings',
  'account',
  'children',
  'plan',
] as const
export type SettingsPage = (typeof SETTINGS_PAGES)[number]

export const SETTINGS_PAGE_TITLES: Record<SettingsPage, string> = {
  theme: '테마 설정',
  font: '글자 스타일',
  numberFont: '숫자 글꼴',
  homeLayout: '첫 화면 구성',
  calendar: '캘린더 설정',
  categories: '카테고리 관리',
  groups: '그룹 관리',
  paymentSources: '분류 관리',
  recurring: '반복 관리',
  savings: '저축 관리',
  account: '계정 및 가족 공유',
  children: '자녀 계정',
  plan: '요금제 안내',
}

/**
 * `{kind:'settings', page}` deep link → page, or null for the hub / unknown values. 'plan' exists only with
 * VITE_PAYMENTS_ENABLED=1 (otherwise it falls back to the hub).
 */
export function parseSettingsPage(page: string | undefined, plansEnabled: boolean = paymentsEnabled()): SettingsPage | null {
  if (page === 'plan' && !plansEnabled) return null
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

/** Quick-add names (contract §2) that no live payment source (분류) uses yet. */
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
  // 상단 색상 (optional): an unknown value leaves this device's choice alone.
  if (isHeaderColor(settings.headerColor)) prefs.headerColor = settings.headerColor
  // 숫자 글꼴 (optional): present → restored, an unknown value becomes the default 동글 (as on iOS).
  if (typeof settings.numberFont === 'string') prefs.numberFont = parseNumberFont(settings.numberFont)
  // 첫 화면 구성 (optional, iOS backups): each value present and valid is restored; a missing or unknown one leaves
  // this device's choice alone. 연간 합계 is showYearlyTotal above. With 결제수단 칩 off, MainScreen clears the
  // hidden source filter by itself (useClearFilterWithoutChips), as iOS does on restore.
  if ((HOME_LAYOUTS as readonly string[]).includes(settings.homeLayout ?? '')) prefs.homeLayout = settings.homeLayout as HomeLayout
  const order = parseBlockOrder(settings.homeBlockOrder)
  if (order) prefs.homeBlockOrder = order
  for (const key of BACKUP_HOME_FLAGS) {
    const flag = settings[key]
    if (typeof flag === 'boolean') prefs[key] = flag
  }
  const preset = parseHomePreset(settings.homeLastPreset)
  if (preset) prefs.homeLastPreset = preset
  return prefs
}

/** "1건" style count line for the restore confirmation. */
export function backupContentsLine(counts: {
  transactions: number
  categories: number
  paymentSources: number
  savingsAccounts: number
  paymentGroups?: number
}): string {
  const parts = [`내역 ${formatNumber(counts.transactions)}건`]
  if (counts.categories) parts.push(`카테고리 ${counts.categories}개`)
  if (counts.paymentGroups) parts.push(`그룹 ${counts.paymentGroups}개`)
  if (counts.paymentSources) parts.push(`분류 ${counts.paymentSources}개`)
  if (counts.savingsAccounts) parts.push(`저축 계좌 ${counts.savingsAccounts}개`)
  return parts.join(' · ')
}

// ---------------------------------------------------------------------------
// Groups (그룹) / 분류 (docs/GROUPS_PLAN.md)

/** Lowercase id of the live group a source belongs to, or null ("그룹 없음": none, missing or deleted group). */
export function liveGroupIdOf(source: PaymentSource, groups: readonly PaymentGroup[]): string | null {
  const id = source.groupId?.toLowerCase()
  if (!id) return null
  return groups.some((g) => !g.deleted && g.id.toLowerCase() === id) ? id : null
}

export interface SourceSection {
  /** null = "그룹 없음". */
  group: PaymentGroup | null
  sources: PaymentSource[]
}

/**
 * Sections of the 분류 page: one per live group (in `sortedGroups` order, even when empty), then "그룹 없음"
 * (only when it has sources). `orderedSources` must already be in display order.
 */
export function sourceSections(
  orderedSources: readonly PaymentSource[],
  orderedGroups: readonly PaymentGroup[],
): SourceSection[] {
  const sections: SourceSection[] = orderedGroups.map((group) => ({ group, sources: [] }))
  const byId = new Map(sections.map((section) => [section.group!.id.toLowerCase(), section]))
  const ungrouped: PaymentSource[] = []
  for (const source of orderedSources) {
    const groupId = liveGroupIdOf(source, orderedGroups)
    const section = groupId ? byId.get(groupId) : undefined
    if (section) section.sources.push(source)
    else ungrouped.push(source)
  }
  if (ungrouped.length > 0) sections.push({ group: null, sources: ungrouped })
  return sections
}

/**
 * Global display order (ids) after moving `sectionIds[index]` by `delta` inside its section: the other
 * section items keep their slots, so the result can go straight to reorderPaymentSources.
 */
export function reorderWithinSection(
  orderedIds: readonly string[],
  sectionIds: readonly string[],
  index: number,
  delta: number,
): string[] {
  const moved = moveItem(sectionIds, index, delta)
  const inSection = new Set(sectionIds)
  let next = 0
  return orderedIds.map((id) => (inSection.has(id) ? moved[next++] : id))
}

/** Budget period of `date` for the basis: salary-day period or the 1st ~ last day of the month. */
export function budgetPeriodRange(date: Date, basis: BudgetPeriodBasis, salaryDay: number): { start: Date; end: Date } {
  if (basis === 'calendar') {
    const y = date.getFullYear()
    const m = date.getMonth() + 1
    return { start: makeDate(y, m, 1), end: makeDate(y, m, daysInMonth(y, m)) }
  }
  const period = budgetPeriod(date, salaryDay)
  return { start: period.start, end: period.end }
}

/** "11월 25일 ~ 12월 24일" */
export function budgetPeriodText(date: Date, basis: BudgetPeriodBasis, salaryDay: number): string {
  const { start, end } = budgetPeriodRange(date, basis, salaryDay)
  return `${koreanMonthDay(start)} ~ ${koreanMonthDay(end)}`
}
