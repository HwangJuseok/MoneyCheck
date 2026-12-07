import { budgetPeriod, dayKey, daysInMonth, makeDate, yearMonth } from './dates'
import type { BudgetPeriodBasis, MonthlyConfig, PaymentSource, Transaction } from './types'
import { isExpenseType } from './types'

/** Filter key for transactions without a (live) payment source. */
export const UNASSIGNED_KEY = 'unassigned'

export const DEFAULT_BUDGET = 1_000_000
export const DEFAULT_SALARY_DAY = 25

function live<T extends { deleted: boolean }>(items: readonly T[]): T[] {
  return items.filter((item) => !item.deleted)
}

/** Ids (lowercase) of payment sources that exist and are not deleted. */
export function liveSourceIds(sources: readonly PaymentSource[]): Set<string> {
  return new Set(live(sources).map((s) => s.id.toLowerCase()))
}

/**
 * Filter key of a transaction: the lowercase payment source id, or "unassigned" when the
 * id is null or points at a missing / deleted source (contract §4).
 */
export function paymentSourceKey(tx: Transaction, liveIds: ReadonlySet<string>): string {
  const id = tx.paymentSourceId?.toLowerCase()
  return id && liveIds.has(id) ? id : UNASSIGNED_KEY
}

/**
 * Transactions visible under the payment-source filter (hidden keys are excluded).
 * Deleted transactions are always dropped. Only the effective hidden keys count (see effectiveHiddenKeys):
 * stale keys are ignored, and a filter that hides every chip hides everything (contract §4).
 */
export function applyScope(
  transactions: readonly Transaction[],
  hiddenKeys: ReadonlySet<string>,
  sources: readonly PaymentSource[],
): Transaction[] {
  const txs = live(transactions)
  if (hiddenKeys.size === 0) return txs
  const hidden = effectiveHiddenKeys(hiddenKeys, transactions, sources)
  if (hidden.size === 0) return txs
  const ids = liveSourceIds(sources)
  return txs.filter((tx) => !hidden.has(paymentSourceKey(tx, ids)))
}

/** True when any live transaction has no live payment source. */
export function hasUnassignedTransactions(
  transactions: readonly Transaction[],
  sources: readonly PaymentSource[],
): boolean {
  const ids = liveSourceIds(sources)
  return live(transactions).some((tx) => paymentSourceKey(tx, ids) === UNASSIGNED_KEY)
}

/** Live payment sources sorted by sortOrder, then name. */
export function sortedPaymentSources(sources: readonly PaymentSource[]): PaymentSource[] {
  return live(sources).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko'))
}

/**
 * Keys of the chips shown in the filter bar: sorted live sources, plus "unassigned" when
 * there are unassigned transactions. Empty when there are no payment sources (bar hidden).
 */
export function filterChipKeys(transactions: readonly Transaction[], sources: readonly PaymentSource[]): string[] {
  const sorted = sortedPaymentSources(sources)
  if (sorted.length === 0) return []
  const keys = sorted.map((s) => s.id.toLowerCase())
  if (hasUnassignedTransactions(transactions, sources)) keys.push(UNASSIGNED_KEY)
  return keys
}

/**
 * Hidden keys that actually apply: the stored keys that are current chip keys. Empty (= show everything)
 * when there are no live payment sources (no chip bar to undo the filter with). Every chip hidden is a
 * valid state (contract §4: nothing is shown). Keys of deleted sources are ignored.
 */
export function effectiveHiddenKeys(
  hiddenKeys: ReadonlySet<string>,
  transactions: readonly Transaction[],
  sources: readonly PaymentSource[],
): Set<string> {
  if (hiddenKeys.size === 0) return new Set()
  const chips = filterChipKeys(transactions, sources)
  const hidden = chips.filter((k) => hiddenKeys.has(k))
  return new Set(hidden)
}

/** True when there are chips and every one of them is hidden (`effectiveHidden` from effectiveHiddenKeys). */
export function allChipsHidden(effectiveHidden: ReadonlySet<string>, chipKeys: readonly string[]): boolean {
  return chipKeys.length > 0 && chipKeys.every((k) => effectiveHidden.has(k))
}

/**
 * Stored hidden keys without stale ones: keys of payment sources that no longer exist (or are deleted)
 * are dropped; "unassigned" is kept. Live keys are never dropped, so an all-hidden filter stays all hidden.
 * Returns `hiddenKeys` itself when nothing was dropped.
 */
export function pruneHiddenKeys(hiddenKeys: readonly string[], sources: readonly PaymentSource[]): readonly string[] {
  if (hiddenKeys.length === 0) return hiddenKeys
  const ids = liveSourceIds(sources)
  const next = hiddenKeys.filter((k) => k === UNASSIGNED_KEY || ids.has(k.toLowerCase()))
  return next.length === hiddenKeys.length ? hiddenKeys : next
}

/** Chip tap: toggles `key`. Hiding the last visible chip keeps everything hidden (contract §4). */
export function toggleHiddenKey(hiddenKeys: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(hiddenKeys)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  return next
}

/**
 * "전체" chip tap: nothing hidden → hide every current chip; otherwise (some or all hidden) → show all.
 * `hiddenKeys` should be the effective keys (see effectiveHiddenKeys).
 */
export function toggleAllHiddenKeys(hiddenKeys: ReadonlySet<string>, chipKeys: readonly string[]): Set<string> {
  return hiddenKeys.size === 0 ? new Set(chipKeys) : new Set()
}

/**
 * Default payment source for a new transaction: the single visible source (unassigned not
 * counted), else the last used one if it still exists, else null (unassigned).
 */
export function defaultPaymentSourceId(
  hiddenKeys: ReadonlySet<string>,
  sources: readonly PaymentSource[],
  lastUsedId: string | null,
): string | null {
  const visible = sortedPaymentSources(sources).filter((s) => !hiddenKeys.has(s.id.toLowerCase()))
  if (visible.length === 1) return visible[0].id.toLowerCase()
  const last = lastUsedId?.toLowerCase()
  if (last && liveSourceIds(sources).has(last)) return last
  return null
}

// ---------------------------------------------------------------------------
// Aggregations. Inputs are usually already scoped with applyScope; deleted rows are ignored.

/** Transactions in the calendar month of `date`. */
export function monthTransactions(transactions: readonly Transaction[], date: Date): Transaction[] {
  const ym = yearMonth(date)
  return live(transactions).filter((tx) => tx.occurredOn.slice(0, 7) === ym)
}

/** Transactions on the calendar day of `date`. */
export function dayTransactions(transactions: readonly Transaction[], date: Date): Transaction[] {
  const key = dayKey(date)
  return live(transactions).filter((tx) => tx.occurredOn === key)
}

export interface Totals {
  income: number
  /** All expenses, fixed expenses included. */
  expense: number
  fixedExpense: number
  /** income - expense of the month. */
  monthlyNet: number
  /** income - expense of the whole year of `date`. */
  yearlyNet: number
}

function sumIncomeExpense(txs: readonly Transaction[]): { income: number; expense: number; fixedExpense: number } {
  let income = 0
  let expense = 0
  let fixedExpense = 0
  for (const tx of txs) {
    if (tx.type === '수입') income += tx.amount
    else {
      expense += tx.amount
      if (tx.type === '고정 지출') fixedExpense += tx.amount
    }
  }
  return { income, expense, fixedExpense }
}

/** Dashboard totals for the month (and year) of `date`. */
export function totals(transactions: readonly Transaction[], date: Date): Totals {
  const month = sumIncomeExpense(monthTransactions(transactions, date))
  const year = String(date.getFullYear()).padStart(4, '0')
  const yearTxs = live(transactions).filter((tx) => tx.occurredOn.slice(0, 4) === year)
  const yearSum = sumIncomeExpense(yearTxs)
  return {
    income: month.income,
    expense: month.expense,
    fixedExpense: month.fixedExpense,
    monthlyNet: month.income - month.expense,
    yearlyNet: yearSum.income - yearSum.expense,
  }
}

export interface DailyTotal {
  income: number
  expense: number
}

/** Per-day income / expense for the given dates, keyed by 'yyyy-MM-dd'. Days without data are absent. */
export function dailyTotals(transactions: readonly Transaction[], dates: readonly Date[]): Map<string, DailyTotal> {
  const result = new Map<string, DailyTotal>()
  if (dates.length === 0) return result
  const keys = new Set(dates.map(dayKey))
  for (const tx of live(transactions)) {
    if (!keys.has(tx.occurredOn)) continue
    const total = result.get(tx.occurredOn) ?? { income: 0, expense: 0 }
    if (tx.type === '수입') total.income += tx.amount
    else total.expense += tx.amount
    result.set(tx.occurredOn, total)
  }
  return result
}

export interface MonthlyBudgetInfo {
  budget: number
  salaryDay: number
}

/** Saved config of the month of `date`, or the defaults (1,000,000 / 25). Read-only. */
export function monthlyBudgetInfo(date: Date, monthlyConfigs: readonly MonthlyConfig[]): MonthlyBudgetInfo {
  const ym = yearMonth(date)
  const config = live(monthlyConfigs).find((c) => c.yearMonth === ym)
  if (config) return { budget: config.budget, salaryDay: config.salaryDay }
  return { budget: DEFAULT_BUDGET, salaryDay: DEFAULT_SALARY_DAY }
}

export interface BudgetStatus {
  budget: number
  spent: number
  /** spent / budget (0 when budget <= 0). */
  progress: number
  remaining: number
  startKey: string
  endKey: string
}

/**
 * Expenses within the budget period containing `date`, against that month's budget. The period is the
 * salary-day period ('salary', default) or the calendar month of `date` ('calendar'). `options.budget`
 * replaces the monthly config budget (group budgets).
 */
export function budgetStatus(
  date: Date,
  monthlyConfigs: readonly MonthlyConfig[],
  transactions: readonly Transaction[],
  options: {
    /** Period basis (household setting). Default 'salary'. */
    basis?: BudgetPeriodBasis
    /** Replaces the month config's budget (group tab: the group's budget of the month). */
    budget?: number
  } = {},
): BudgetStatus {
  const info = monthlyBudgetInfo(date, monthlyConfigs)
  const period = options.basis === 'calendar' ? calendarMonthPeriod(date) : budgetPeriod(date, info.salaryDay)
  const budget = options.budget ?? info.budget
  let spent = 0
  for (const tx of live(transactions)) {
    if (!isExpenseType(tx.type)) continue
    if (tx.occurredOn >= period.startKey && tx.occurredOn <= period.endKey) spent += tx.amount
  }
  return {
    budget,
    spent,
    progress: budget > 0 ? spent / budget : 0,
    remaining: budget - spent,
    startKey: period.startKey,
    endKey: period.endKey,
  }
}

/** 1st ~ last day keys of the calendar month of `date`. */
function calendarMonthPeriod(date: Date): { startKey: string; endKey: string } {
  const y = date.getFullYear()
  const m = date.getMonth() + 1
  return { startKey: dayKey(makeDate(y, m, 1)), endKey: dayKey(makeDate(y, m, daysInMonth(y, m))) }
}
