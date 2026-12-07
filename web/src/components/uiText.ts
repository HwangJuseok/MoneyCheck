// Display strings shared by main-screen components (ported from the iOS views).

import { formatNumber, type BudgetStatus } from '../domain'

/** "M월" this year, "yyyy년 M월" otherwise (iOS MainView.monthTitle). */
export function monthTitle(date: Date, today: Date = new Date()): string {
  const month = date.getMonth() + 1
  return date.getFullYear() === today.getFullYear() ? `${month}월` : `${date.getFullYear()}년 ${month}월`
}

/**
 * iOS DashboardView.budgetCaption. `groupName` (group tab) prefixes the caption: "주석 예산 64% 사용 · …".
 * A budget of 0 (not set) reads "예산이 설정되지 않았어요" either way.
 */
export function budgetCaption(status: BudgetStatus, groupName?: string): string {
  if (status.budget <= 0) return '예산이 설정되지 않았어요'
  const percent = Math.round(status.progress * 100)
  const title = groupName ? `${groupName} 예산` : '예산'
  if (status.remaining >= 0) return `${title} ${percent}% 사용 · 남은 금액 ${formatNumber(status.remaining)}원`
  return `${title} ${percent}% 사용 · ${formatNumber(-status.remaining)}원 초과`
}

/** "+12,000원" / "-12,000원" (iOS TransactionListRow.amountText). */
export function signedAmount(type: string, amount: number): string {
  return `${type === '수입' ? '+' : '-'}${formatNumber(amount)}원`
}
