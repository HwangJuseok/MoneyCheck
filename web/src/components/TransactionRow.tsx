import { parseDayKey, shortMonthDay, type PaymentSource, type ResolvedCategory, type Transaction } from '../domain'
import { CategoryIcon } from './CategoryIcon'
import styles from './TransactionRow.module.css'
import { signedAmount } from './uiText'

interface TransactionRowProps {
  transaction: Transaction
  category: ResolvedCategory
  /** Live payment source of the row, if any. */
  source?: PaymentSource | null
  onClick?: () => void
}

/** Text color of an amount / badge: the text-safe -ink variant of the type color (tokens.css). */
function typeColorVar(type: Transaction['type']): string {
  return type === '수입' ? 'var(--income-ink)' : type === '고정 지출' ? 'var(--fixed-ink)' : 'var(--expense-ink)'
}

/** One transaction (iOS TransactionListRow) + payment source badge. */
export function TransactionRow({ transaction: tx, category, source, onClick }: TransactionRowProps) {
  const label = [
    category.name,
    tx.memo || '메모 없음',
    signedAmount(tx.type, tx.amount),
    source ? source.name : null,
    tx.isRecurring ? '반복' : null,
    tx.type === '고정 지출' ? '고정' : null,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <button type="button" className={styles.row} onClick={onClick} aria-label={label}>
      <CategoryIcon iconName={category.iconName} color={category.color} />
      <span className={styles.titleColumn}>
        <span className={styles.titleLine}>
          <span className={styles.name}>{category.name}</span>
          {tx.isRecurring && (
            <span className={styles.badge} style={{ color: 'var(--emerald)' }}>
              반복
            </span>
          )}
          {tx.type === '고정 지출' && (
            <span className={styles.badge} style={{ color: typeColorVar('고정 지출') }}>
              고정
            </span>
          )}
          {source && (
            <span className={styles.badge} style={{ color: source.colorHex }}>
              <span className={styles.sourceDot} style={{ background: source.colorHex }} />
              {source.name}
            </span>
          )}
        </span>
        <span className={styles.memo}>{tx.memo || '메모 없음'}</span>
      </span>
      <span className={styles.amountColumn}>
        <span className={styles.amount} style={{ color: typeColorVar(tx.type) }}>
          {signedAmount(tx.type, tx.amount)}
        </span>
        <span className={styles.date}>{shortMonthDay(parseDayKey(tx.occurredOn))}</span>
      </span>
    </button>
  )
}
