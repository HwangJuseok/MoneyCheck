import { useMemo } from 'react'
import { CalendarDays } from 'lucide-react'
import { ALL_GROUP_KEY, dayTransactions, koreanDateAndWeekday } from '../domain'
import { actions, useApp } from '../data/appStore'
import {
  useAllSourcesHidden,
  useCategoryResolver,
  usePaymentSourceMap,
  useScopedTransactions,
  useSelectedGroupKey,
  useTabSources,
} from '../data/selectors'
import styles from './DayList.module.css'
import { NumberedText } from './NumberedText'
import { TransactionRow } from './TransactionRow'

function emptyText(emptyGroup: boolean, allHidden: boolean): string {
  if (emptyGroup) return '이 그룹에 분류가 없어요'
  if (allHidden) return '선택한 분류가 없어요'
  return '등록된 내역이 없어요.'
}

/** Selected-day transactions (iOS MainView.selectedDateTransactions), payment-source filtered, on one surface card. */
export function DayList({ showHeader = true }: { showHeader?: boolean }) {
  const selectedDate = useApp((s) => s.selectedDate)
  const scoped = useScopedTransactions()
  const resolve = useCategoryResolver()
  const sources = usePaymentSourceMap()
  const allHidden = useAllSourcesHidden()
  // A group tab without sources has nothing in scope (GROUPS_PLAN §4 empty texts).
  const groupKey = useSelectedGroupKey()
  const tabSources = useTabSources()
  const emptyGroup = groupKey !== ALL_GROUP_KEY && tabSources.length === 0
  const items = useMemo(() => dayTransactions(scoped, selectedDate), [scoped, selectedDate])

  return (
    <section className={styles.dayList} aria-label="선택한 날짜의 내역">
      <div className={styles.card}>
        {showHeader && (
          <div className={styles.header}>
            {/* Count sits right after the date (not at the far right, where the phone's floating buttons are).
                "선택한 날짜" stays in the heading for screen readers only (no small label above a heading). */}
            <div className={styles.titleRow}>
              <h2 className={styles.date}>
                <span className="visually-hidden">선택한 날짜 </span>
                <NumberedText text={koreanDateAndWeekday(selectedDate)} />
              </h2>
              <span className={styles.count}>{items.length}건</span>
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div className={styles.empty}>
            <CalendarDays className={styles.emptyIcon} size={24} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.emptyText}>{emptyText(emptyGroup, allHidden)}</p>
          </div>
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
      </div>
    </section>
  )
}
