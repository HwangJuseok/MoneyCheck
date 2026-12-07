import { useMemo } from 'react'
import { dayTransactions, koreanDateAndWeekday } from '../domain'
import { actions, useApp } from '../data/appStore'
import { useAllSourcesHidden, useCategoryResolver, usePaymentSourceMap, useScopedTransactions } from '../data/selectors'
import styles from './DayList.module.css'
import { TransactionRow } from './TransactionRow'

/** Selected-day transactions (iOS MainView.selectedDateTransactions), payment-source filtered. */
export function DayList({ showHeader = true }: { showHeader?: boolean }) {
  const selectedDate = useApp((s) => s.selectedDate)
  const scoped = useScopedTransactions()
  const resolve = useCategoryResolver()
  const sources = usePaymentSourceMap()
  const allHidden = useAllSourcesHidden()
  const items = useMemo(() => dayTransactions(scoped, selectedDate), [scoped, selectedDate])

  return (
    <section className={styles.dayList} aria-label="선택한 날짜의 내역">
      {showHeader && (
        <div className={styles.header}>
          <span className={styles.caption}>선택한 날짜</span>
          {/* Count sits right after the date (not at the far right, where the phone's floating buttons are). */}
          <div className={styles.titleRow}>
            <h2 className={styles.date}>{koreanDateAndWeekday(selectedDate)}</h2>
            <span className={styles.count}>{items.length}건</span>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className={styles.empty}>{allHidden ? '선택한 결제수단이 없어요' : '등록된 내역이 없어요.'}</p>
      ) : (
        <ul className={styles.list}>
          {items.map((tx) => (
            <li key={tx.id} className={styles.item}>
              <TransactionRow
                transaction={tx}
                category={resolve(tx.category)}
                source={tx.paymentSourceId ? sources.get(tx.paymentSourceId.toLowerCase()) : null}
                onClick={() => actions().openSheet({ kind: 'form', txId: tx.id })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
