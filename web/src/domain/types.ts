// Domain models shared by the web app. Names and enum values follow docs/SYNC_CONTRACT.md.

export const TRANSACTION_TYPES = ['수입', '지출', '고정 지출'] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]

export const BUILT_IN_CATEGORIES = [
  '식비',
  '교통/차량',
  '의료비',
  '문화생활',
  '마트/생필품',
  '교육',
  '구독비',
  '월급',
  '보너스',
  '기타',
] as const
export type BuiltInCategory = (typeof BUILT_IN_CATEGORIES)[number]

export const CATEGORY_KINDS = ['지출', '수입'] as const
export type CategoryKind = (typeof CATEGORY_KINDS)[number]

export const SAVINGS_KINDS = ['예금', '적금', '비상금', '투자'] as const
export type SavingsKind = (typeof SAVINGS_KINDS)[number]

/** iOS AppTheme rawValues. */
export const APP_THEMES = ['System', 'Light', 'Dark', 'Pink', 'BlackPink'] as const
export type AppTheme = (typeof APP_THEMES)[number]

export interface Transaction {
  id: string
  householdId: string
  /** Local calendar date 'yyyy-MM-dd'. */
  occurredOn: string
  type: TransactionType
  amount: number
  /** Built-in rawValue ('식비' …) or 'custom:<uuid>'. */
  category: string
  memo: string
  paymentSourceId: string | null
  isRecurring: boolean
  isAppliedRecurring: boolean
  recurringSeriesId: string | null
  deleted: boolean
  clientUpdatedMs: number
}

export interface CategoryDef {
  id: string
  name: string
  /** SF Symbol name. */
  iconName: string
  kind: CategoryKind
  colorHex: string | null
  sortOrder: number
  deleted: boolean
  clientUpdatedMs: number
}

export interface PaymentSource {
  id: string
  name: string
  colorHex: string
  sortOrder: number
  /**
   * Group (lowercase uuid) this source belongs to. null / undefined / an id of a missing or deleted group
   * = no group (docs/GROUPS_PLAN.md). Optional so older literals stay valid; rows always carry it.
   */
  groupId?: string | null
  deleted: boolean
  clientUpdatedMs: number
}

/** 그룹 (payment_groups): the level above payment sources ("분류"). */
export interface PaymentGroup {
  id: string
  name: string
  colorHex: string
  sortOrder: number
  /** Default monthly budget of the group. 0 = not set. */
  defaultBudget: number
  deleted: boolean
  clientUpdatedMs: number
}

/** Per-month budget of a group (group_budgets). Rows are never deleted: budget null = no override that month. */
export interface GroupBudget {
  /** Lowercase group uuid. */
  groupId: string
  /** 'yyyy-MM' */
  yearMonth: string
  budget: number | null
  deleted: boolean
  clientUpdatedMs: number
}

/** Household-wide key-value setting (household_settings). */
export interface HouseholdSetting {
  key: string
  value: string
  deleted: boolean
  clientUpdatedMs: number
}

/** household_settings key of the budget period basis. */
export const BUDGET_PERIOD_BASIS_KEY = 'budget_period_basis'
/**
 * household_settings key of the "그룹 없는 지출" budget (sources without a group and 미지정), a whole-won
 * number as text. Missing / invalid = 0. Only used while the household has groups (GROUPS_PLAN §4).
 */
export const UNGROUPED_BUDGET_KEY = 'ungrouped_budget'
export const BUDGET_PERIOD_BASES = ['salary', 'calendar'] as const
/** 'salary' = salary-day period (default), 'calendar' = 1st to last day of the month. */
export type BudgetPeriodBasis = (typeof BUDGET_PERIOD_BASES)[number]

export interface MonthlyConfig {
  /** 'yyyy-MM' */
  yearMonth: string
  /** 1...31 */
  salaryDay: number
  budget: number
  deleted: boolean
  clientUpdatedMs: number
}

export interface SavingsAccount {
  id: string
  name: string
  kind: SavingsKind
  amount: number
  deleted: boolean
  clientUpdatedMs: number
}

export function isTransactionType(value: unknown): value is TransactionType {
  return typeof value === 'string' && (TRANSACTION_TYPES as readonly string[]).includes(value)
}

export function isBuiltInCategory(value: unknown): value is BuiltInCategory {
  return typeof value === 'string' && (BUILT_IN_CATEGORIES as readonly string[]).includes(value)
}

export function isCategoryKind(value: unknown): value is CategoryKind {
  return typeof value === 'string' && (CATEGORY_KINDS as readonly string[]).includes(value)
}

export function isSavingsKind(value: unknown): value is SavingsKind {
  return typeof value === 'string' && (SAVINGS_KINDS as readonly string[]).includes(value)
}

export function isExpenseType(type: TransactionType): boolean {
  return type === '지출' || type === '고정 지출'
}

// ---------------------------------------------------------------------------
// Server rows (snake_case, contract §3). Only client-writable columns are listed;
// every row object always carries every key (PostgREST bulk upsert requirement).

export interface TransactionRow {
  household_id: string
  id: string
  occurred_on: string
  type: TransactionType
  amount: number
  category: string
  memo: string
  payment_source_id: string | null
  is_recurring: boolean
  is_applied_recurring: boolean
  recurring_series_id: string | null
  deleted: boolean
  client_updated_ms: number
}

export interface CategoryRow {
  household_id: string
  id: string
  name: string
  icon_name: string
  kind: CategoryKind
  color_hex: string | null
  sort_order: number
  deleted: boolean
  client_updated_ms: number
}

export interface PaymentSourceRow {
  household_id: string
  id: string
  name: string
  color_hex: string
  sort_order: number
  group_id: string | null
  deleted: boolean
  client_updated_ms: number
}

export interface PaymentGroupRow {
  household_id: string
  id: string
  name: string
  color_hex: string
  sort_order: number
  default_budget: number
  deleted: boolean
  client_updated_ms: number
}

export interface GroupBudgetRow {
  household_id: string
  group_id: string
  year_month: string
  budget: number | null
  deleted: boolean
  client_updated_ms: number
}

export interface HouseholdSettingRow {
  household_id: string
  key: string
  value: string
  deleted: boolean
  client_updated_ms: number
}

export interface MonthlyConfigRow {
  household_id: string
  year_month: string
  salary_day: number
  budget: number
  deleted: boolean
  client_updated_ms: number
}

export interface SavingsAccountRow {
  household_id: string
  id: string
  name: string
  kind: SavingsKind
  amount: number
  deleted: boolean
  client_updated_ms: number
}

/** Loose input type: rows from the server may contain extra columns and numeric strings. */
type Loose<T> = { readonly [K in keyof T]?: unknown } | Readonly<Record<string, unknown>>

function num(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(n) ? n : fallback
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function uuidOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value.toLowerCase() : null
}

function bool(value: unknown): boolean {
  return value === true
}

function dateOnly(value: unknown): string {
  // occurred_on is 'yyyy-MM-dd'; tolerate a timestamp suffix just in case.
  return str(value).slice(0, 10)
}

export function transactionFromRow(row: Loose<TransactionRow>): Transaction {
  return {
    id: str(row.id).toLowerCase(),
    householdId: str(row.household_id).toLowerCase(),
    occurredOn: dateOnly(row.occurred_on),
    type: isTransactionType(row.type) ? row.type : '지출',
    amount: num(row.amount),
    category: str(row.category, '기타') || '기타',
    memo: str(row.memo),
    paymentSourceId: uuidOrNull(row.payment_source_id),
    isRecurring: bool(row.is_recurring),
    isAppliedRecurring: bool(row.is_applied_recurring),
    recurringSeriesId: uuidOrNull(row.recurring_series_id),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function transactionToRow(t: Transaction, householdId: string = t.householdId): TransactionRow {
  return {
    household_id: householdId.toLowerCase(),
    id: t.id.toLowerCase(),
    occurred_on: t.occurredOn,
    type: t.type,
    amount: t.amount,
    category: t.category,
    memo: t.memo,
    payment_source_id: t.paymentSourceId ? t.paymentSourceId.toLowerCase() : null,
    is_recurring: t.isRecurring,
    is_applied_recurring: t.isAppliedRecurring,
    recurring_series_id: t.recurringSeriesId ? t.recurringSeriesId.toLowerCase() : null,
    deleted: t.deleted,
    client_updated_ms: Math.trunc(t.clientUpdatedMs),
  }
}

export function categoryFromRow(row: Loose<CategoryRow>): CategoryDef {
  return {
    id: str(row.id).toLowerCase(),
    name: str(row.name),
    iconName: str(row.icon_name, 'questionmark.circle') || 'questionmark.circle',
    kind: isCategoryKind(row.kind) ? row.kind : '지출',
    colorHex: typeof row.color_hex === 'string' && row.color_hex ? row.color_hex : null,
    sortOrder: num(row.sort_order),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function categoryToRow(c: CategoryDef, householdId: string): CategoryRow {
  return {
    household_id: householdId.toLowerCase(),
    id: c.id.toLowerCase(),
    name: c.name,
    icon_name: c.iconName,
    kind: c.kind,
    color_hex: c.colorHex,
    sort_order: Math.trunc(c.sortOrder),
    deleted: c.deleted,
    client_updated_ms: Math.trunc(c.clientUpdatedMs),
  }
}

export function paymentSourceFromRow(row: Loose<PaymentSourceRow>): PaymentSource {
  return {
    id: str(row.id).toLowerCase(),
    name: str(row.name),
    colorHex: str(row.color_hex, '#8395A7') || '#8395A7',
    sortOrder: num(row.sort_order),
    groupId: uuidOrNull(row.group_id),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

/** Always carries group_id (null = no group), so an upsert never leaves a stale group behind. */
export function paymentSourceToRow(p: PaymentSource, householdId: string): PaymentSourceRow {
  return {
    household_id: householdId.toLowerCase(),
    id: p.id.toLowerCase(),
    name: p.name,
    color_hex: p.colorHex,
    sort_order: Math.trunc(p.sortOrder),
    group_id: p.groupId ? p.groupId.toLowerCase() : null,
    deleted: p.deleted,
    client_updated_ms: Math.trunc(p.clientUpdatedMs),
  }
}

export function paymentGroupFromRow(row: Loose<PaymentGroupRow>): PaymentGroup {
  return {
    id: str(row.id).toLowerCase(),
    name: str(row.name),
    colorHex: str(row.color_hex, '#8395A7') || '#8395A7',
    sortOrder: num(row.sort_order),
    defaultBudget: Math.max(0, num(row.default_budget)),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function paymentGroupToRow(g: PaymentGroup, householdId: string): PaymentGroupRow {
  return {
    household_id: householdId.toLowerCase(),
    id: g.id.toLowerCase(),
    name: g.name,
    color_hex: g.colorHex,
    sort_order: Math.trunc(g.sortOrder),
    default_budget: Math.max(0, g.defaultBudget),
    deleted: g.deleted,
    client_updated_ms: Math.trunc(g.clientUpdatedMs),
  }
}

export function groupBudgetFromRow(row: Loose<GroupBudgetRow>): GroupBudget {
  const budget = row.budget == null ? null : num(row.budget, NaN)
  return {
    groupId: str(row.group_id).toLowerCase(),
    yearMonth: str(row.year_month),
    budget: budget == null || Number.isNaN(budget) ? null : Math.max(0, budget),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function groupBudgetToRow(b: GroupBudget, householdId: string): GroupBudgetRow {
  return {
    household_id: householdId.toLowerCase(),
    group_id: b.groupId.toLowerCase(),
    year_month: b.yearMonth,
    budget: b.budget == null ? null : Math.max(0, b.budget),
    deleted: b.deleted,
    client_updated_ms: Math.trunc(b.clientUpdatedMs),
  }
}

export function householdSettingFromRow(row: Loose<HouseholdSettingRow>): HouseholdSetting {
  return {
    key: str(row.key),
    value: str(row.value),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function householdSettingToRow(s: HouseholdSetting, householdId: string): HouseholdSettingRow {
  return {
    household_id: householdId.toLowerCase(),
    key: s.key,
    value: s.value,
    deleted: s.deleted,
    client_updated_ms: Math.trunc(s.clientUpdatedMs),
  }
}

export function monthlyConfigFromRow(row: Loose<MonthlyConfigRow>): MonthlyConfig {
  return {
    yearMonth: str(row.year_month),
    salaryDay: Math.min(31, Math.max(1, Math.trunc(num(row.salary_day, 25)))),
    budget: num(row.budget),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function monthlyConfigToRow(m: MonthlyConfig, householdId: string): MonthlyConfigRow {
  return {
    household_id: householdId.toLowerCase(),
    year_month: m.yearMonth,
    salary_day: Math.min(31, Math.max(1, Math.trunc(m.salaryDay))),
    budget: m.budget,
    deleted: m.deleted,
    client_updated_ms: Math.trunc(m.clientUpdatedMs),
  }
}

export function savingsAccountFromRow(row: Loose<SavingsAccountRow>): SavingsAccount {
  return {
    id: str(row.id).toLowerCase(),
    name: str(row.name),
    kind: isSavingsKind(row.kind) ? row.kind : '예금',
    amount: num(row.amount),
    deleted: bool(row.deleted),
    clientUpdatedMs: num(row.client_updated_ms),
  }
}

export function savingsAccountToRow(s: SavingsAccount, householdId: string): SavingsAccountRow {
  return {
    household_id: householdId.toLowerCase(),
    id: s.id.toLowerCase(),
    name: s.name,
    kind: s.kind,
    amount: s.amount,
    deleted: s.deleted,
    client_updated_ms: Math.trunc(s.clientUpdatedMs),
  }
}
