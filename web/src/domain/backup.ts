// Backup file compatible with iOS BackupPayload (contract §4): camelCase keys, ISO 8601 dates
// without fractional seconds (iOS JSONDecoder .iso8601 rejects them).

import { dayKey, daysInMonth, makeDate } from './dates'
import { nextPaletteColor } from './palette'
import type { CategoryDef, MonthlyConfig, PaymentSource, SavingsAccount, Transaction } from './types'
import { isCategoryKind, isSavingsKind, isTransactionType } from './types'
import { newId } from './uuid'

/** Device-local settings block of the iOS backup (passed through; the web maps what it uses). */
export interface BackupSettings {
  /** AppTheme rawValue ('System' | 'Light' | 'Dark' | 'Pink' | 'BlackPink'). */
  theme: string
  notificationsEnabled: boolean
  /** ISO 8601. */
  notificationTime: string
  fontName: string
  calendarStartWeekday: number
  showYearlyTotal: boolean
}

export interface BackupState {
  transactions: readonly Transaction[]
  categories: readonly CategoryDef[]
  savingsAccounts: readonly SavingsAccount[]
  paymentSources: readonly PaymentSource[]
  monthlyConfigs: readonly MonthlyConfig[]
  settings?: BackupSettings | null
}

export interface BackupData {
  transactions: Transaction[]
  categories: CategoryDef[]
  savingsAccounts: SavingsAccount[]
  paymentSources: PaymentSource[]
  /** null when the file has no monthlyConfigs key (old backups): leave existing configs alone. */
  monthlyConfigs: MonthlyConfig[] | null
  settings: BackupSettings | null
}

export class BackupParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupParseError'
  }
}

// ---------------------------------------------------------------------------
// JSON shapes (iOS field names)

interface BackupTransactionJson {
  id: string
  date: string
  type: string
  amount: number
  category: string
  memo: string
  isRecurring: boolean
  isAppliedRecurring?: boolean
  paymentSourceID?: string | null
  recurringSeriesID?: string | null
}

interface BackupCategoryJson {
  id?: string
  name: string
  iconName: string
  kind: string
  colorHex?: string | null
}

interface BackupSavingsAccountJson {
  /** Optional: older backups have no id (a new one is generated on read). */
  id?: string
  name: string
  kind: string
  amount: number
}

interface BackupPaymentSourceJson {
  id: string
  name: string
  colorHex: string
  sortOrder: number
}

interface BackupMonthlyConfigJson {
  yearMonth: string
  salaryDay: string
  budget: number
}

interface BackupPayloadJson {
  transactions: BackupTransactionJson[]
  categories: BackupCategoryJson[]
  savingsAccounts: BackupSavingsAccountJson[]
  settings?: BackupSettings
  monthlyConfigs?: BackupMonthlyConfigJson[]
  paymentSources?: BackupPaymentSourceJson[]
}

/** ISO 8601 without milliseconds, UTC ("2026-09-17T03:00:00Z"). */
export function toIsoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function noonOf(year: number, month: number, day: number): Date {
  const d = makeDate(year, month, day)
  d.setHours(12, 0, 0, 0)
  return d
}

/** Serializes live (non-deleted) data to an iOS-compatible backup JSON string. */
export function toBackupJson(state: BackupState): string {
  const payload: BackupPayloadJson = {
    transactions: state.transactions
      .filter((t) => !t.deleted)
      .map((t) => {
        const [y, m, d] = t.occurredOn.split('-').map(Number)
        return {
          id: t.id.toLowerCase(),
          // Local noon of the stored day (same convention iOS uses for pulled dates).
          date: toIsoSeconds(noonOf(y, m, d)),
          type: t.type,
          amount: t.amount,
          category: t.category,
          memo: t.memo,
          isRecurring: t.isRecurring,
          isAppliedRecurring: t.isAppliedRecurring,
          paymentSourceID: t.paymentSourceId,
          recurringSeriesID: t.recurringSeriesId,
        }
      }),
    categories: state.categories
      .filter((c) => !c.deleted)
      .map((c) => ({ id: c.id.toLowerCase(), name: c.name, iconName: c.iconName, kind: c.kind, colorHex: c.colorHex })),
    savingsAccounts: state.savingsAccounts
      .filter((s) => !s.deleted)
      .map((s) => ({ id: s.id.toLowerCase(), name: s.name, kind: s.kind, amount: s.amount })),
    monthlyConfigs: state.monthlyConfigs
      .filter((c) => !c.deleted)
      .map((c) => {
        const [y, m] = c.yearMonth.split('-').map(Number)
        // iOS stores salaryDay as a Date and reads its day component; clamp to the month's length.
        const day = Math.min(Math.max(c.salaryDay, 1), daysInMonth(y, m))
        return { yearMonth: c.yearMonth, salaryDay: toIsoSeconds(noonOf(y, m, day)), budget: c.budget }
      }),
    paymentSources: state.paymentSources
      .filter((p) => !p.deleted)
      .map((p) => ({ id: p.id.toLowerCase(), name: p.name, colorHex: p.colorHex, sortOrder: p.sortOrder })),
  }
  if (state.settings) {
    payload.settings = { ...state.settings }
  }
  return JSON.stringify(payload)
}

// ---------------------------------------------------------------------------
// Parsing

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(path: string, expected: string): never {
  throw new BackupParseError(`${path}: ${expected} 형식이 아니에요.`)
}

function reqString(obj: Json, key: string, path: string): string {
  const v = obj[key]
  if (typeof v !== 'string') fail(`${path}.${key}`, 'string')
  return v
}

function reqNumber(obj: Json, key: string, path: string): number {
  const v = obj[key]
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${path}.${key}`, 'number')
  return v
}

function reqBool(obj: Json, key: string, path: string): boolean {
  const v = obj[key]
  if (typeof v !== 'boolean') fail(`${path}.${key}`, 'boolean')
  return v
}

function optBool(obj: Json, key: string): boolean | undefined {
  const v = obj[key]
  return typeof v === 'boolean' ? v : undefined
}

function optUuid(obj: Json, key: string): string | null {
  const v = obj[key]
  return typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null
}

function reqDate(obj: Json, key: string, path: string): Date {
  const text = reqString(obj, key, path)
  const date = new Date(text)
  if (Number.isNaN(date.getTime())) fail(`${path}.${key}`, 'ISO 8601 date')
  return date
}

function reqArray(obj: Json, key: string, path: string): unknown[] {
  const v = obj[key]
  if (!Array.isArray(v)) fail(`${path}.${key}`, 'array')
  return v
}

function elements(list: unknown[], path: string): Json[] {
  return list.map((item, i) => {
    if (!isObject(item)) fail(`${path}[${i}]`, 'object')
    return item
  })
}

function parseSettings(value: unknown): BackupSettings | null {
  if (!isObject(value)) return null
  const time = typeof value.notificationTime === 'string' ? new Date(value.notificationTime) : null
  if (
    typeof value.theme !== 'string' ||
    typeof value.notificationsEnabled !== 'boolean' ||
    !time ||
    Number.isNaN(time.getTime()) ||
    typeof value.fontName !== 'string' ||
    typeof value.calendarStartWeekday !== 'number' ||
    typeof value.showYearlyTotal !== 'boolean'
  ) {
    return null
  }
  return {
    theme: value.theme,
    notificationsEnabled: value.notificationsEnabled,
    notificationTime: toIsoSeconds(time),
    fontName: value.fontName,
    calendarStartWeekday: value.calendarStartWeekday,
    showYearlyTotal: value.showYearlyTotal,
  }
}

export interface FromBackupOptions {
  /** householdId stamped on imported transactions (default ''). */
  householdId?: string
  /** clientUpdatedMs stamped on imported rows (default Date.now()). */
  nowMs?: number
}

/**
 * Parses an iOS or web backup. Old iOS files without the new optional fields are accepted.
 * Like iOS, rows with an unknown transaction type / category kind / savings kind are skipped;
 * a missing required field throws BackupParseError.
 */
export function fromBackupJson(text: string, options: FromBackupOptions = {}): BackupData {
  const householdId = (options.householdId ?? '').toLowerCase()
  const nowMs = options.nowMs ?? Date.now()

  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    throw new BackupParseError('JSON 파일이 아니에요.')
  }
  if (!isObject(root)) fail('$', 'object')

  const transactions: Transaction[] = []
  for (const [i, item] of elements(reqArray(root, 'transactions', '$'), '$.transactions').entries()) {
    const path = `$.transactions[${i}]`
    const id = reqString(item, 'id', path).trim().toLowerCase()
    const date = reqDate(item, 'date', path)
    const type = reqString(item, 'type', path)
    const amount = reqNumber(item, 'amount', path)
    const category = reqString(item, 'category', path)
    const memo = reqString(item, 'memo', path)
    const isRecurring = reqBool(item, 'isRecurring', path)
    if (!isTransactionType(type)) continue
    transactions.push({
      id: id || newId(),
      householdId,
      occurredOn: dayKey(date),
      type,
      amount,
      category: category || '기타',
      memo,
      paymentSourceId: optUuid(item, 'paymentSourceID'),
      isRecurring,
      isAppliedRecurring: optBool(item, 'isAppliedRecurring') ?? false,
      recurringSeriesId: optUuid(item, 'recurringSeriesID'),
      deleted: false,
      clientUpdatedMs: nowMs,
    })
  }

  const categories: CategoryDef[] = []
  for (const [i, item] of elements(reqArray(root, 'categories', '$'), '$.categories').entries()) {
    const path = `$.categories[${i}]`
    const name = reqString(item, 'name', path)
    const iconName = reqString(item, 'iconName', path)
    const kind = reqString(item, 'kind', path)
    if (!isCategoryKind(kind)) continue
    const colorHex = typeof item.colorHex === 'string' && item.colorHex ? item.colorHex : null
    categories.push({
      id: optUuid(item, 'id') ?? newId(),
      name,
      iconName,
      kind,
      colorHex,
      sortOrder: 0,
      deleted: false,
      clientUpdatedMs: nowMs,
    })
  }

  const savingsAccounts: SavingsAccount[] = []
  for (const [i, item] of elements(reqArray(root, 'savingsAccounts', '$'), '$.savingsAccounts').entries()) {
    const path = `$.savingsAccounts[${i}]`
    const name = reqString(item, 'name', path)
    const kind = reqString(item, 'kind', path)
    const amount = reqNumber(item, 'amount', path)
    if (!isSavingsKind(kind)) continue
    savingsAccounts.push({ id: optUuid(item, 'id') ?? newId(), name, kind, amount, deleted: false, clientUpdatedMs: nowMs })
  }

  const paymentSources: PaymentSource[] = []
  if (Array.isArray(root.paymentSources)) {
    for (const [i, item] of elements(root.paymentSources, '$.paymentSources').entries()) {
      const path = `$.paymentSources[${i}]`
      const name = reqString(item, 'name', path)
      const colorHex = typeof item.colorHex === 'string' && item.colorHex ? item.colorHex : nextPaletteColor(i)
      const sortOrder = typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : i
      paymentSources.push({
        id: optUuid(item, 'id') ?? newId(),
        name,
        colorHex,
        sortOrder,
        deleted: false,
        clientUpdatedMs: nowMs,
      })
    }
  }

  let monthlyConfigs: MonthlyConfig[] | null = null
  if (Array.isArray(root.monthlyConfigs)) {
    const byMonth = new Map<string, MonthlyConfig>()
    for (const [i, item] of elements(root.monthlyConfigs, '$.monthlyConfigs').entries()) {
      const path = `$.monthlyConfigs[${i}]`
      const ym = reqString(item, 'yearMonth', path)
      const salaryDate = reqDate(item, 'salaryDay', path)
      const budget = reqNumber(item, 'budget', path)
      if (!/^\d{4}-\d{2}$/.test(ym)) continue
      // iOS reads Calendar.current.component(.day, from: salaryDay).
      byMonth.set(ym, {
        yearMonth: ym,
        salaryDay: salaryDate.getDate(),
        budget,
        deleted: false,
        clientUpdatedMs: nowMs,
      })
    }
    monthlyConfigs = [...byMonth.values()]
  }

  return {
    transactions,
    categories,
    savingsAccounts,
    paymentSources,
    monthlyConfigs,
    settings: parseSettings(root.settings),
  }
}
