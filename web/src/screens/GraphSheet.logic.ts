// Graph period ranges and category summaries (iOS GraphView).

import {
  addDays,
  addMonths,
  applyTabScope,
  dayKey,
  endOfMonth,
  koreanMonthDay,
  koreanYearMonth,
  makeDate,
  startOfMonth,
  weekdayNumber,
  type PaymentGroup,
  type PaymentSource,
  type ResolvedCategory,
  type Transaction,
} from '../domain'

export const GRAPH_PERIODS = ['주간', '월간', '년간'] as const
export type GraphPeriod = (typeof GRAPH_PERIODS)[number]

export interface PeriodRange {
  start: Date
  /** Last day (inclusive). */
  end: Date
  startKey: string
  endKey: string
}

/** First day of the week containing `date` (startWeekday: 1 = Sunday, 2 = Monday). */
export function startOfWeek(date: Date, startWeekday: 1 | 2): Date {
  return addDays(date, -((weekdayNumber(date) - startWeekday + 7) % 7))
}

export function periodRange(period: GraphPeriod, date: Date, startWeekday: 1 | 2): PeriodRange {
  let start: Date
  let end: Date
  switch (period) {
    case '주간':
      start = startOfWeek(date, startWeekday)
      end = addDays(start, 6)
      break
    case '월간':
      start = startOfMonth(date)
      end = endOfMonth(date)
      break
    case '년간':
      start = makeDate(date.getFullYear(), 1, 1)
      end = makeDate(date.getFullYear(), 12, 31)
      break
  }
  return { start, end, startKey: dayKey(start), endKey: dayKey(end) }
}

/** "12월 7일 ~ 12월 13일" / "2026년 12월" / "2026년". */
export function periodTitle(period: GraphPeriod, date: Date, startWeekday: 1 | 2): string {
  switch (period) {
    case '주간': {
      const range = periodRange(period, date, startWeekday)
      return `${koreanMonthDay(range.start)} ~ ${koreanMonthDay(range.end)}`
    }
    case '월간':
      return koreanYearMonth(date)
    case '년간':
      return `${date.getFullYear()}년`
  }
}

/** Moves the reference date by one week / month / year. */
export function shiftPeriod(period: GraphPeriod, date: Date, delta: number): Date {
  switch (period) {
    case '주간':
      return addDays(date, 7 * delta)
    case '월간':
      return addMonths(date, delta)
    case '년간':
      return addMonths(date, 12 * delta)
  }
}

const NO_HIDDEN_KEYS: ReadonlySet<string> = new Set()

/**
 * Live transactions the graph uses: the main screen's group-tab scope (applyTabScope) without the
 * payment-source chip filter. "all" (or an unknown / deleted group) → every live transaction; a group →
 * only transactions of that group's sources (unassigned ones excluded), same as the main screen.
 */
export function graphTransactions(
  transactions: readonly Transaction[],
  sources: readonly PaymentSource[],
  groups: readonly PaymentGroup[],
  groupKey: string,
): Transaction[] {
  return applyTabScope(transactions, NO_HIDDEN_KEYS, sources, groups, groupKey)
}

export interface CategorySummary {
  category: ResolvedCategory
  amount: number
  /** 0…1 */
  percentage: number
}

/**
 * Income or expense (fixed included) totals per resolved category key within the range, largest first.
 * Keys that do not resolve (deleted custom categories) are merged into '기타'.
 */
export function categorySummaries(
  transactions: readonly Transaction[],
  range: Pick<PeriodRange, 'startKey' | 'endKey'>,
  isIncome: boolean,
  resolve: (key: string) => ResolvedCategory,
): CategorySummary[] {
  const amounts = new Map<string, number>()
  const categories = new Map<string, ResolvedCategory>()
  let total = 0
  for (const tx of transactions) {
    if (tx.deleted) continue
    if (tx.occurredOn < range.startKey || tx.occurredOn > range.endKey) continue
    if ((tx.type === '수입') !== isIncome) continue
    const category = resolve(tx.category)
    categories.set(category.key, category)
    amounts.set(category.key, (amounts.get(category.key) ?? 0) + tx.amount)
    total += tx.amount
  }
  if (total <= 0) return []
  return [...amounts.entries()]
    .map(([key, amount]) => ({ category: categories.get(key) as ResolvedCategory, amount, percentage: amount / total }))
    .sort((a, b) => b.amount - a.amount || a.category.key.localeCompare(b.category.key))
}

/** "37%" (truncated like iOS Int(percentage * 100)). */
export function percentText(percentage: number): string {
  return `${Math.trunc(percentage * 100 + 1e-9)}%`
}
