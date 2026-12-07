// Display strings shared by main-screen components (ported from the iOS views).

import { formatNumber, type BudgetStatus } from '../domain'

/** "M월" this year, "yyyy년 M월" otherwise (iOS MainView.monthTitle). */
export function monthTitle(date: Date, today: Date = new Date()): string {
  const month = date.getMonth() + 1
  return date.getFullYear() === today.getFullYear() ? `${month}월` : `${date.getFullYear()}년 ${month}월`
}

/** iOS DashboardView.budgetCaption. */
export function budgetCaption(status: BudgetStatus): string {
  if (status.budget <= 0) return '예산이 설정되지 않았어요'
  const percent = Math.round(status.progress * 100)
  if (status.remaining >= 0) return `예산 ${percent}% 사용 · 남은 금액 ${formatNumber(status.remaining)}원`
  return `예산 ${percent}% 사용 · ${formatNumber(-status.remaining)}원 초과`
}

/** "+12,000원" / "-12,000원" (iOS TransactionListRow.amountText). */
export function signedAmount(type: string, amount: number): string {
  return `${type === '수입' ? '+' : '-'}${formatNumber(amount)}원`
}
