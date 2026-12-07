import { useId, useMemo, useState } from 'react'
import { availableCategories, isDayKey, TRANSACTION_TYPES, type TransactionType } from '../domain'
import { useApp } from '../data/appStore'
import { usePaymentSources } from '../data/selectors'
import { AmountField } from '../components/AmountField'
import { Chip, ChipRow } from '../components/ChipGroup'
import { Overlay } from '../components/Overlay'
import { SegmentedControl } from '../components/SegmentedControl'
import { typeColorVar, type OcrItem } from './OcrImport.logic'
import styles from './OcrImport.module.css'

const TYPE_OPTIONS = TRANSACTION_TYPES.map((t) => ({ value: t, label: t }))

interface OcrEditDialogProps {
  item: OcrItem
  onSave: (item: OcrItem) => void
  onCancel: () => void
}

/** Edits one recognized item before it is added (iOS opens TransactionFormView in OCR mode). */
export function OcrEditDialog({ item, onSave, onCancel }: OcrEditDialogProps) {
  const [draft, setDraft] = useState(item)
  const customDefs = useApp((s) => s.categories)
  const theme = useApp((s) => s.prefs.theme)
  const sources = usePaymentSources()
  const categories = useMemo(() => availableCategories(draft.type, customDefs, theme), [draft.type, customDefs, theme])
  const titleId = useId()
  const ids = { amount: useId(), date: useId(), memo: useId() }
  const update = (patch: Partial<OcrItem>) => setDraft((d) => ({ ...d, ...patch }))

  const changeType = (type: TransactionType) => {
    const next = availableCategories(type, customDefs, theme)
    update({ type, category: next.some((c) => c.key === draft.category) ? draft.category : next[0].key })
  }

  const sourceSelected = draft.paymentSourceId ? sources.some((s) => s.id.toLowerCase() === draft.paymentSourceId) : false
  const canSave = draft.amount > 0 && isDayKey(draft.date)

  return (
    <Overlay onClose={onCancel} placement="bottom" labelledBy={titleId} className={styles.editPanel}>
      <form
        className={styles.edit}
        onSubmit={(e) => {
          e.preventDefault()
          if (canSave) onSave(draft)
        }}
      >
        <h2 id={titleId} className={styles.editTitle}>
          내역 수정
        </h2>

        <SegmentedControl label="구분" options={TYPE_OPTIONS} value={draft.type} onChange={changeType} selectedColor={typeColorVar} />

        <div className={styles.field}>
          <label className={styles.caption} htmlFor={ids.amount}>
            금액
          </label>
          <AmountField id={ids.amount} label="금액" value={draft.amount || null} onChange={(v) => update({ amount: v ?? 0 })} placeholder="0" />
        </div>

        <div className={styles.field}>
          <span className={styles.caption}>카테고리</span>
          <ChipRow label="카테고리" wrap>
            {categories.map((c) => (
              <Chip key={c.key} label={c.name} dotColor={c.color} color={c.color} selected={c.key === draft.category} onClick={() => update({ category: c.key })} />
            ))}
          </ChipRow>
        </div>

        <div className={styles.field}>
          <span className={styles.caption}>결제수단</span>
          <ChipRow label="결제수단" wrap>
            <Chip label="미지정" selected={!sourceSelected} onClick={() => update({ paymentSourceId: null })} />
            {sources.map((s) => {
              const id = s.id.toLowerCase()
              return <Chip key={id} label={s.name} dotColor={s.colorHex} color={s.colorHex} selected={draft.paymentSourceId === id} onClick={() => update({ paymentSourceId: id })} />
            })}
          </ChipRow>
        </div>

        <div className={styles.fieldRow}>
          <label className={styles.caption} htmlFor={ids.date}>
            날짜
          </label>
          <input id={ids.date} className={styles.input} type="date" value={draft.date} onChange={(e) => update({ date: e.target.value })} />
        </div>

        <div className={styles.field}>
          <label className={styles.caption} htmlFor={ids.memo}>
            메모
          </label>
          <input
            id={ids.memo}
            className={styles.input}
            type="text"
            value={draft.memo}
            maxLength={80}
            placeholder="메모 (가맹점)"
            onChange={(e) => update({ memo: e.target.value })}
          />
        </div>

        <div className={styles.editButtons}>
          <button type="button" className={styles.secondaryButton} onClick={onCancel}>
            취소
          </button>
          <button type="submit" className={styles.primaryButton} disabled={!canSave}>
            완료
          </button>
        </div>
      </form>
    </Overlay>
  )
}
