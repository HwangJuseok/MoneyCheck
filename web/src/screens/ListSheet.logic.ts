// Month list grouping (iOS ListView.daySections).

import { formatNumber, monthTransactions, parseDayKey, type Transaction } from '../domain'

export interface DaySection {
  /** 'yyyy-MM-dd' */
  key: string
  date: Date
  transactions: Transaction[]
  /** income - expenses of the day */
  net: number
}

/** Live transactions of the month of `monthDate`, grouped by day, newest day first. */
export function daySections(transactions: readonly Transaction[], monthDate: Date): DaySection[] {
  const byDay = new Map<string, Transaction[]>()
  for (const tx of monthTransactions(transactions, monthDate)) {
    const list = byDay.get(tx.occurredOn)
    if (list) list.push(tx)
    else byDay.set(tx.occurredOn, [tx])
  }
  return [...byDay.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((key) => {
      const txs = byDay.get(key) ?? []
      const net = txs.reduce((sum, tx) => (tx.type === '수입' ? sum + tx.amount : sum - tx.amount), 0)
      return { key, date: parseDayKey(key), transactions: txs, net }
    })
}

/** "+12,000원" for >= 0, "-12,000원" otherwise (iOS ListView.signedAmountString). */
export function signedNet(value: number): string {
  return `${value >= 0 ? '+' : '-'}${formatNumber(Math.abs(value))}원`
}
