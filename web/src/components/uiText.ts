// Display strings shared by main-screen components (ported from the iOS views).

import { formatNumber, type BudgetStatus } from '../domain'

/** "M월" this year, "yyyy년 M월" otherwise (iOS MainView.monthTitle). */
export function monthTitle(date: Date, today: Date = new Date()): string {
  const month = date.getMonth() + 1
  return date.getFullYear() === today.getFullYear() ? `${month}월` : `${date.getFullYear()}년 ${month}월`
}

/** monthTitle split for the top bar: "2025년 12월" → year "2025년" + month "12월"; "12월" has no year part. */
export function splitMonthTitle(title: string): { year?: string; month: string } {
  const match = /^(\d+년) (.+)$/.exec(title)
  return match ? { year: match[1], month: match[2] } : { month: title }
}

/**
 * iOS DashboardView.budgetCaption. `groupName` (group tab) prefixes the caption: "주석 예산 64% 사용 · …".
 * A budget of 0 (not set) reads "예산이 설정되지 않았어요" either way.
 * The web dashboard shows the two halves apart: budgetUsageText as the caption under the bar,
 * budgetRemainingText as the amount of the "남은 예산" ledger line.
 */
export function budgetCaption(status: BudgetStatus, groupName?: string): string {
  if (status.budget <= 0) return budgetUsageText(status, groupName)
  const remaining = budgetRemainingText(status)
  return `${budgetUsageText(status, groupName)} · ${status.remaining >= 0 ? `남은 금액 ${remaining}` : remaining}`
}

/** "예산 97% 사용" / "주석 예산 64% 사용"; "예산이 설정되지 않았어요" when the budget is 0. */
export function budgetUsageText(status: BudgetStatus, groupName?: string): string {
  if (status.budget <= 0) return '예산이 설정되지 않았어요'
  const percent = Math.round(status.progress * 100)
  const title = groupName ? `${groupName} 예산` : '예산'
  return `${title} ${percent}% 사용`
}

/** Amount of the "남은 예산" line: "31,750원", or "20,000원 초과" over budget. */
export function budgetRemainingText(status: BudgetStatus): string {
  if (status.remaining >= 0) return `${formatNumber(status.remaining)}원`
  return `${formatNumber(-status.remaining)}원 초과`
}

/** Over budget (remaining < 0): "예산보다 150,000원 더 썼어요"; null while within the budget. */
export function budgetOverText(status: BudgetStatus): string | null {
  if (status.budget <= 0 || status.remaining >= 0) return null
  return `예산보다 ${formatNumber(-status.remaining)}원 더 썼어요`
}

/** "+12,000원" / "-12,000원" (iOS TransactionListRow.amountText). */
export function signedAmount(type: string, amount: number): string {
  return `${type === '수입' ? '+' : '-'}${formatNumber(amount)}원`
}
