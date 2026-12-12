import { parseDayKey, shortMonthDay, type PaymentSource, type ResolvedCategory, type Transaction } from '../domain'
import { CategoryIcon } from './CategoryIcon'
import styles from './TransactionRow.module.css'
import { signedAmount } from './uiText'
import { WonAmount } from './WonAmount'

interface TransactionRowProps {
  transaction: Transaction
  category: ResolvedCategory
  /** Live payment source of the row, if any. */
  source?: PaymentSource | null
  onClick?: () => void
}

function typeColorVar(type: Transaction['type']): string {
  return type === '수입' ? 'var(--income)' : type === '고정 지출' ? 'var(--fixed)' : 'var(--expense)'
}

/**
 * One transaction (iOS TransactionListRow, design comp D): category circle 38, category name (15/700) with the
 * 반복 / 고정 badges, then "● 분류, 메모" (source dot in the source color); signed amount (16, type ink) over
 * the date.
 */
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
  const detail = [source?.name, tx.memo || '메모 없음'].filter(Boolean).join(', ')

  return (
    <button type="button" className={styles.row} onClick={onClick} aria-label={label}>
      <CategoryIcon iconName={category.iconName} color={category.color} size={38} />
      <span className={styles.titleColumn}>
        <span className={styles.titleLine}>
          <span className={styles.name}>{category.name}</span>
          {tx.isRecurring && (
            <span className={styles.badge} style={{ color: 'var(--recurring)' }}>
              반복
            </span>
          )}
          {tx.type === '고정 지출' && (
            <span className={styles.badge} style={{ color: typeColorVar('고정 지출') }}>
              고정
            </span>
          )}
        </span>
        <span className={styles.memo}>
          {source && <span className={styles.sourceDot} style={{ background: source.colorHex }} />}
          <span className={styles.memoText}>{detail}</span>
        </span>
      </span>
      <span className={styles.amountColumn}>
        <span className={styles.amount} style={{ color: typeColorVar(tx.type) }}>
          <WonAmount value={tx.amount} sign={tx.type === '수입' ? '+' : '-'} />
        </span>
        <span className={styles.date}>{shortMonthDay(parseDayKey(tx.occurredOn))}</span>
      </span>
    </button>
  )
}
