// 씀씀이 지도: the spending circle under each calendar day (design comp D, docs/design-comps/README.md).
// The circle's size is measured against the daily budget, not against the month's biggest day, so one large
// payment (rent) does not shrink every other day to a dot.

/** Smallest circle (px), growth factor (px per √(expense ÷ daily budget)) and the cap (px). */
export const SPEND_DOT_MIN = 6
export const SPEND_DOT_GROWTH = 9
export const SPEND_DOT_MAX = 24

export interface SpendDot {
  /** Diameter in px, SPEND_DOT_MIN … SPEND_DOT_MAX. */
  diameter: number
  /** The formula went past the cap (more than ~4× the daily budget): drawn with an extra thin ring. */
  capped: boolean
}

/** d = 6 + 9·√(expense ÷ dailyBudget), at most 24 px. null when there is no expense or no daily budget. */
export function spendDotSize(expense: number, dailyBudget: number): SpendDot | null {
  if (!(expense > 0) || !(dailyBudget > 0) || !Number.isFinite(dailyBudget)) return null
  const raw = SPEND_DOT_MIN + SPEND_DOT_GROWTH * Math.sqrt(expense / dailyBudget)
  return { diameter: Math.min(SPEND_DOT_MAX, raw), capped: raw > SPEND_DOT_MAX }
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Daily budget = monthly budget ÷ days in the month. Without a budget (0 or less), the median expense of the
 * month's spending days stands in; 0 when the month has no spending days either (then no circles are drawn).
 */
export function dailySpendBasis(monthBudget: number, daysInMonth: number, dayExpenses: readonly number[]): number {
  if (monthBudget > 0 && daysInMonth > 0) return monthBudget / daysInMonth
  return median(dayExpenses.filter((v) => v > 0))
}
