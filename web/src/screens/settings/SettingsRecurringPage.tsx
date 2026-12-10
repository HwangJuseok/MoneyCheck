// 반복 관리: active recurring templates (contract §4), "반복 해제" ends a series.

import { useMemo, useState } from 'react'
import { Plus, Repeat } from 'lucide-react'
import { CategoryIcon } from '../../components/CategoryIcon'
import { signedAmount } from '../../components/uiText'
import type { Transaction } from '../../domain'
import { actions, useApp } from '../../data/appStore'
import { useCategoryResolver, usePaymentSourceMap } from '../../data/selectors'
import { SettingsConfirm, SettingsEmpty, SettingsGroup, SettingsPageHeader, SettingsRow } from './SettingsUI'
import { recurringDayLabel, recurringTemplates } from './settingsUtil'
import styles from './Settings.module.css'

function typeColor(type: Transaction['type']): string {
  return type === '수입' ? 'var(--income-ink)' : type === '고정 지출' ? 'var(--fixed-ink)' : 'var(--expense-ink)'
}

export function SettingsRecurringPage({ onBack }: { onBack: () => void }) {
  const transactions = useApp((s) => s.transactions)
  const templates = useMemo(() => recurringTemplates(transactions), [transactions])
  const resolve = useCategoryResolver()
  const sources = usePaymentSourceMap()
  const [stopping, setStopping] = useState<Transaction | null>(null)

  // New transaction form with 반복 already on.
  const addRecurring = () => actions().openSheet({ kind: 'form', recurring: true })

  return (
    <>
      <SettingsPageHeader
        title="반복 관리"
        onBack={onBack}
        action={
          <button type="button" className={styles.headerAction} onClick={addRecurring} aria-label="반복 내역 추가">
            <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
            추가
          </button>
        }
      />
      {templates.length === 0 ? (
        <SettingsEmpty icon={Repeat} title="반복 중인 내역이 없어요" text="아래 반복 내역 추가로 매달 자동으로 기록해 보세요." />
      ) : (
        <SettingsGroup footer="반복을 해제해도 이미 만들어진 내역은 그대로 남아요.">
          <ul className={styles.list}>
            {templates.map((tx) => {
              const category = resolve(tx.category)
              const source = tx.paymentSourceId ? sources.get(tx.paymentSourceId.toLowerCase()) : undefined
              return (
                <li key={tx.id} className={styles.recurringItem}>
                  <div className={styles.recurringTop}>
                    <span className={styles.recurringDay}>{recurringDayLabel(tx)}</span>
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => setStopping(tx)}
                      aria-label={`${category.name} ${recurringDayLabel(tx)} 반복 해제`}
                    >
                      반복 해제
                    </button>
                  </div>
                  <div className={styles.recurringMain}>
                    <CategoryIcon iconName={category.iconName} color={category.color} size={36} />
                    <span className={styles.rowText}>
                      <span className={styles.rowTitle}>{category.name}</span>
                      <span className={styles.rowSubtitle}>
                        {source ? (
                          <span className={styles.sourceBadge} style={{ color: source.colorHex }}>
                            <span className={`${styles.dot} ${styles.dotXs}`} style={{ background: source.colorHex }} />
                            {source.name}
                          </span>
                        ) : (
                          '분류 미지정'
                        )}
                        {tx.memo ? ` · ${tx.memo}` : ''}
                      </span>
                    </span>
                    <span className={styles.amount} style={{ color: typeColor(tx.type) }}>
                      {signedAmount(tx.type, tx.amount)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </SettingsGroup>
      )}
      <SettingsGroup>
        <SettingsRow
          leading={
            <span className={`${styles.rowIcon} ${styles.rowIconAccent}`} aria-hidden="true">
              <Plus size={20} />
            </span>
          }
          title="반복 내역 추가"
          accent
          chevron={false}
          onClick={addRecurring}
        />
      </SettingsGroup>
      {stopping && (
        <SettingsConfirm
          title="반복을 해제할까요?"
          message="다음 달부터 자동으로 추가되지 않아요. 이미 만들어진 내역은 그대로 남아요."
          confirmLabel="반복 해제"
          destructive
          onConfirm={() => {
            void actions().setRecurring(stopping.id, false)
            setStopping(null)
          }}
          onCancel={() => setStopping(null)}
        />
      )}
    </>
  )
}
