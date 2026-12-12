// Backup file compatible with iOS BackupPayload (contract §4): camelCase keys, ISO 8601 dates
// without fractional seconds (iOS JSONDecoder .iso8601 rejects them).

import { dayKey, daysInMonth, makeDate } from './dates'
import { nextPaletteColor } from './palette'
import type {
  CategoryDef,
  GroupBudget,
  HouseholdSetting,
  MonthlyConfig,
  PaymentGroup,
  PaymentSource,
  SavingsAccount,
  Transaction,
} from './types'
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
  /** Optional 상단 색상 key ('basic' | 'sky' | 'cobalt' | 'navy' | 'green' | 'pink'); older files have none. */
  headerColor?: string
  /**
   * Optional former 숫자 글꼴 ('dongle' | 'kongal' | 'malang' | 'sseukssak' | 'futura' | 'followText'); older files have
   * none. Newer iOS files write the handmade key or 'followText' here (older clients) and the 글꼴 name in fontName;
   * the web restores merge(fontName, numberFont) (data/prefs.ts fontStyleFromBackup).
   */
  numberFont?: string
  /**
   * Optional 첫 화면 구성 (iOS BackupSettings, same names as the prefs; older files have none). homeLayout is
   * 'summaryFirst' | 'calendarFirst' | 'weekly' | 'custom', homeBlockOrder "summary,calendar,dayList", homeLastPreset
   * 'simple' | 'normal' | 'detailed' (absent when none was chosen). 연간 합계 is showYearlyTotal above.
   */
  homeLayout?: string
  homeBlockOrder?: string
  homeShowIncome?: boolean
  homeShowExpense?: boolean
  homeShowMonthlyTotal?: boolean
  homeShowBudgetBar?: boolean
  homeShowSourceChips?: boolean
  homeShowDayAmounts?: boolean
  homeShowSpendCircles?: boolean
  homeLastPreset?: string
}

/** The optional 첫 화면 구성 switches of BackupSettings. */
export const BACKUP_HOME_FLAGS = [
  'homeShowIncome',
  'homeShowExpense',
  'homeShowMonthlyTotal',
  'homeShowBudgetBar',
  'homeShowSourceChips',
  'homeShowDayAmounts',
  'homeShowSpendCircles',
] as const satisfies readonly (keyof BackupSettings)[]

export interface BackupState {
  transactions: readonly Transaction[]
  categories: readonly CategoryDef[]
  savingsAccounts: readonly SavingsAccount[]
  paymentSources: readonly PaymentSource[]
  monthlyConfigs: readonly MonthlyConfig[]
  /** Given → the file gets paymentGroups / groupBudgets keys (and paymentSources[].groupID for live groups). */
  paymentGroups?: readonly PaymentGroup[]
  groupBudgets?: readonly GroupBudget[]
  householdSettings?: readonly HouseholdSetting[]
  settings?: BackupSettings | null
}

export interface BackupData {
  transactions: Transaction[]
  categories: CategoryDef[]
  savingsAccounts: SavingsAccount[]
  paymentSources: PaymentSource[]
  /** null when the file has no monthlyConfigs key (old backups): leave existing configs alone. */
  monthlyConfigs: MonthlyConfig[] | null
  /**
   * null / absent when the file has no paymentGroups key (older files): leave groups and group budgets
   * alone and ignore paymentSources[].groupId (docs/GROUPS_PLAN.md §4).
   */
  paymentGroups?: PaymentGroup[] | null
  /** Rows of the file (lowercase group ids of the file; null budgets are read as null). */
  groupBudgets?: GroupBudget[]
  /** null / absent when the file has no householdSettings key. */
  householdSettings?: HouseholdSetting[] | null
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
  groupID?: string | null
}

interface BackupPaymentGroupJson {
  id: string
  name: string
  colorHex: string
  sortOrder: number
  defaultBudget: number
}

interface BackupGroupBudgetJson {
  groupID: string
  yearMonth: string
  budget: number
}

interface BackupHouseholdSettingJson {
  key: string
  value: string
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
  paymentGroups?: BackupPaymentGroupJson[]
  groupBudgets?: BackupGroupBudgetJson[]
  householdSettings?: BackupHouseholdSettingJson[]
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
  const liveGroups = state.paymentGroups?.filter((g) => !g.deleted)
  const liveGroupIds = new Set((liveGroups ?? []).map((g) => g.id.toLowerCase()))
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
      .map((p) => {
        const json: BackupPaymentSourceJson = { id: p.id.toLowerCase(), name: p.name, colorHex: p.colorHex, sortOrder: p.sortOrder }
        if (liveGroups) {
          const groupId = p.groupId?.toLowerCase()
          json.groupID = groupId && liveGroupIds.has(groupId) ? groupId : null
        }
        return json
      }),
  }
  if (liveGroups) {
    payload.paymentGroups = liveGroups.map((g) => ({
      id: g.id.toLowerCase(),
      name: g.name,
      colorHex: g.colorHex,
      sortOrder: g.sortOrder,
      defaultBudget: g.defaultBudget,
    }))
    // Rows without a budget (null = "use the default") and rows of groups not in the file are left out.
    payload.groupBudgets = (state.groupBudgets ?? [])
      .filter((b) => !b.deleted && b.budget != null && liveGroupIds.has(b.groupId.toLowerCase()))
      .map((b) => ({ groupID: b.groupId.toLowerCase(), yearMonth: b.yearMonth, budget: b.budget as number }))
  }
  if (state.householdSettings) {
    payload.householdSettings = state.householdSettings
      .filter((s) => !s.deleted)
      .map((s) => ({ key: s.key, value: s.value }))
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
  const settings: BackupSettings = {
    theme: value.theme,
    notificationsEnabled: value.notificationsEnabled,
    notificationTime: toIsoSeconds(time),
    fontName: value.fontName,
    calendarStartWeekday: value.calendarStartWeekday,
    showYearlyTotal: value.showYearlyTotal,
  }
  // Optional and passed through as text; prefsFromBackupSettings ignores values it does not know.
  if (typeof value.headerColor === 'string') settings.headerColor = value.headerColor
  if (typeof value.numberFont === 'string') settings.numberFont = value.numberFont
  if (typeof value.homeLayout === 'string') settings.homeLayout = value.homeLayout
  if (typeof value.homeBlockOrder === 'string') settings.homeBlockOrder = value.homeBlockOrder
  for (const key of BACKUP_HOME_FLAGS) {
    const flag = value[key]
    if (typeof flag === 'boolean') settings[key] = flag
  }
  if (typeof value.homeLastPreset === 'string') settings.homeLastPreset = value.homeLastPreset
  return settings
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
        groupId: optUuid(item, 'groupID'),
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

  let paymentGroups: PaymentGroup[] | null = null
  if (Array.isArray(root.paymentGroups)) {
    paymentGroups = []
    for (const [i, item] of elements(root.paymentGroups, '$.paymentGroups').entries()) {
      const path = `$.paymentGroups[${i}]`
      const name = reqString(item, 'name', path)
      const colorHex = typeof item.colorHex === 'string' && item.colorHex ? item.colorHex : nextPaletteColor(i)
      const sortOrder = typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : i
      const budget = item.defaultBudget
      const defaultBudget = typeof budget === 'number' && Number.isFinite(budget) && budget > 0 ? budget : 0
      paymentGroups.push({
        id: optUuid(item, 'id') ?? newId(),
        name,
        colorHex,
        sortOrder,
        defaultBudget,
        deleted: false,
        clientUpdatedMs: nowMs,
      })
    }
  }

  const groupBudgets = new Map<string, GroupBudget>()
  if (Array.isArray(root.groupBudgets)) {
    for (const item of elements(root.groupBudgets, '$.groupBudgets')) {
      const groupId = optUuid(item, 'groupID')
      const ym = item.yearMonth
      const budget = item.budget
      if (!groupId || typeof ym !== 'string' || !/^\d{4}-\d{2}$/.test(ym)) continue
      const value = typeof budget === 'number' && Number.isFinite(budget) ? Math.max(0, budget) : null
      groupBudgets.set(`${groupId}|${ym}`, { groupId, yearMonth: ym, budget: value, deleted: false, clientUpdatedMs: nowMs })
    }
  }

  let householdSettings: HouseholdSetting[] | null = null
  if (Array.isArray(root.householdSettings)) {
    const byKey = new Map<string, HouseholdSetting>()
    for (const item of elements(root.householdSettings, '$.householdSettings')) {
      const key = item.key
      if (typeof key !== 'string' || key.length < 1 || key.length > 64) continue
      const value = typeof item.value === 'string' ? item.value : ''
      byKey.set(key, { key, value, deleted: false, clientUpdatedMs: nowMs })
    }
    householdSettings = [...byKey.values()]
  }

  return {
    transactions,
    categories,
    savingsAccounts,
    paymentSources,
    monthlyConfigs,
    paymentGroups,
    groupBudgets: [...groupBudgets.values()],
    householdSettings,
    settings: parseSettings(root.settings),
  }
}
