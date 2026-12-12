import { useMemo, useState } from 'react'
import { koreanDayHeader, koreanYearMonth, type Transaction } from '../domain'
import { actions, useApp } from '../data/appStore'
import { useAllTransactions, useCategoryResolver, usePaymentSourceMap } from '../data/selectors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { NumberedText } from '../components/NumberedText'
import { PeriodNavigator } from '../components/PeriodNavigator'
import { SwipeActionRow } from '../components/SwipeActionRow'
import { TransactionRow } from '../components/TransactionRow'
import { signedAmount } from '../components/uiText'
import { daySections, signedNet } from './ListSheet.logic'
import { NestedTransactionForm } from './TransactionForm'
import styles from './ListSheet.module.css'

export interface ListContentProps {
  /** Desktop right panel: no sheet chrome; rows open the form through the sheet router. */
  embedded?: boolean
}

/** Month list grouped by day (iOS ListView). Uses all transactions, not the payment-source filter. */
export function ListContent({ embedded = false }: ListContentProps) {
  const currentDate = useApp((s) => s.currentDate)
  const all = useAllTransactions()
  const resolve = useCategoryResolver()
  const sources = usePaymentSourceMap()
  const sections = useMemo(() => daySections(all, currentDate), [all, currentDate])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null)

  const open = (id: string) => (embedded ? actions().openSheet({ kind: 'form', txId: id }) : setEditingId(id))

  return (
    <div className={styles.root} data-embedded={embedded || undefined}>
      <div className={styles.header}>
        <PeriodNavigator
          title={koreanYearMonth(currentDate)}
          onPrev={() => actions().moveMonth(-1)}
          onNext={() => actions().moveMonth(1)}
          prevLabel="이전 달"
          nextLabel="다음 달"
        />
      </div>

      {sections.length === 0 ? (
        <p className={styles.empty}>작성된 내역이 없어요</p>
      ) : (
        <div className={styles.sections}>
          {sections.map((section) => (
            <section key={section.key} className={styles.section} aria-label={koreanDayHeader(section.date)}>
              <h3 className={styles.sectionHeader}>
                <span>
                  <NumberedText text={koreanDayHeader(section.date)} />
                </span>
                <span className={styles.sectionNet} style={{ color: section.net >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                  {signedNet(section.net)}
                </span>
              </h3>
              <ul className={styles.list}>
                {section.transactions.map((tx) => {
                  const category = resolve(tx.category)
                  return (
                    <li key={tx.id} className={styles.item}>
                      <SwipeActionRow
                        onAction={() => setPendingDelete(tx)}
                        actionAriaLabel={`${category.name} ${signedAmount(tx.type, tx.amount)} 삭제`}
                      >
                        <TransactionRow
                          transaction={tx}
                          category={category}
                          source={tx.paymentSourceId ? sources.get(tx.paymentSourceId.toLowerCase()) : null}
                          onClick={() => open(tx.id)}
                        />
                      </SwipeActionRow>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {editingId && <NestedTransactionForm txId={editingId} onClose={() => setEditingId(null)} />}
      {pendingDelete && (
        <ConfirmDialog
          title="이 내역을 삭제할까요?"
          message="삭제한 내역은 되돌릴 수 없어요."
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const id = pendingDelete.id
            setPendingDelete(null)
            void actions().deleteTransaction(id)
          }}
        />
      )}
    </div>
  )
}

/** Sheet router entry ({ kind: 'list' }). */
export function ListSheet() {
  return <ListContent />
}
