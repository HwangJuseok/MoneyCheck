import { createElement, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Calculator, CalendarPlus, NotebookPen, Repeat, Trash2 } from 'lucide-react'
import {
  availableCategories,
  dayKey,
  defaultPaymentSourceIdForTab,
  formatNumber,
  isDayKey,
  koreanDateAndWeekday,
  parseDayKey,
  type TransactionType,
} from '../domain'
import { actions, useApp } from '../data/appStore'
import { useCategoryResolver, usePaymentSources } from '../data/selectors'
import { CalculatorPad } from '../components/CalculatorPad'
import { AmountField } from '../components/AmountField'
import { Chip, ChipRow } from '../components/ChipGroup'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { iconForSymbol } from '../components/icons'
import { MultiDatePicker } from '../components/MultiDatePicker'
import { SegmentedControl } from '../components/SegmentedControl'
import { textOnFill } from '../components/fillText'
import { Sheet, SheetTopBar } from '../components/Sheet'
import { useInSheet } from '../components/sheetBar'
import { Switch } from '../components/Switch'
import type { SheetProps } from '../sheets/types'
import {
  buildDrafts,
  categoryForType,
  editPatch,
  toggleDateKey,
  typeColor,
  validateForm,
  type FormValues,
} from './TransactionForm.logic'
import styles from './TransactionForm.module.css'

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: '수입', label: '수입' },
  { value: '지출', label: '지출' },
  { value: '고정 지출', label: '고정 지출' },
]

/** 미지정 chip fill (display only, never stored): ink-soft, a neutral theme token. */
const UNASSIGNED_COLOR = 'var(--text-secondary)'

export interface TransactionFormProps {
  /** Transaction to edit; a new one is created when absent or not found. */
  txId?: string
  /** 'yyyy-MM-dd' preset for a new transaction (default: the selected calendar day). */
  date?: string
  /** New transaction starts with 반복 on (ignored when editing). */
  recurring?: boolean
  /** Called after save / delete (closes the sheet). */
  onDone: () => void
}

interface InitialState {
  editingId: string | null
  values: FormValues
  dateKey: string
}

function initialState(txId: string | undefined, date: string | undefined, recurring: boolean): InitialState {
  const s = actions()
  const tx = txId ? s.transactions.find((t) => t.id === txId && !t.deleted) : undefined
  if (tx) {
    return {
      editingId: tx.id,
      values: {
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        memo: tx.memo,
        paymentSourceId: tx.paymentSourceId,
        isRecurring: tx.isRecurring,
      },
      dateKey: tx.occurredOn,
    }
  }
  return {
    editingId: null,
    values: {
      type: '지출',
      amount: 0,
      category: '식비',
      memo: '',
      paymentSourceId: defaultPaymentSourceIdForTab(
        s.hiddenPaymentSourceKeys,
        s.paymentSources,
        s.paymentGroups,
        s.selectedGroupKey,
        s.prefs.lastPaymentSourceID,
      ),
      isRecurring: recurring,
    },
    dateKey: date && isDayKey(date) ? date : dayKey(s.selectedDate),
  }
}

/** Add / edit form (iOS TransactionFormView). Photos are device-local in v1, so the web omits them. */
export function TransactionFormContent({ txId, date, recurring = false, onDone }: TransactionFormProps) {
  const [initial] = useState(() => initialState(txId, date, recurring))
  const editingId = initial.editingId
  const [values, setValues] = useState<FormValues>(initial.values)
  const [dateKey, setDateKey] = useState(initial.dateKey)
  const [multiDate, setMultiDate] = useState(false)
  const [dateKeys, setDateKeys] = useState<string[]>([])
  const [calculatorOpen, setCalculatorOpen] = useState(false)
  const [directInput, setDirectInput] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const errorRef = useRef<HTMLParagraphElement>(null)
  // Editing inside a sheet: 삭제 / 저장 live in the sheet's title bar (always visible) instead of the form's end.
  const topBar = useInSheet() && editingId != null

  const customDefs = useApp((s) => s.categories)
  const theme = useApp((s) => s.prefs.theme)
  const startWeekday = useApp((s) => s.prefs.calendarStartWeekday)
  const sources = usePaymentSources()
  const resolve = useCategoryResolver()
  const categories = useMemo(() => availableCategories(values.type, customDefs, theme), [values.type, customDefs, theme])
  const selectedCategoryKey = resolve(values.category).key
  const sourceSelected = values.paymentSourceId ? sources.some((s) => s.id.toLowerCase() === values.paymentSourceId) : false

  const ids = {
    amount: useId(),
    category: useId(),
    source: useId(),
    multi: useId(),
    date: useId(),
    memo: useId(),
    repeat: useId(),
    repeatCaption: useId(),
    form: useId(),
  }

  const color = typeColor(values.type)
  const canSave = values.amount > 0
  const update = (patch: Partial<FormValues>) => {
    setValues((v) => ({ ...v, ...patch }))
    setError(null)
  }

  // The message can be far from the button that triggered it (top-bar 저장 vs. a long form).
  useEffect(() => {
    if (!error) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [error])

  const changeType = (type: TransactionType) => {
    const next = availableCategories(type, customDefs, theme)
    update({ type, category: categoryForType(values.category, next, resolve) })
  }

  const save = () => {
    const message = validateForm(values, !editingId && multiDate, dateKeys)
    if (message) {
      setError(message)
      return
    }
    if (editingId) {
      const current = actions().transactions.find((t) => t.id === editingId)
      if (current) void actions().updateTransaction(editingId, editPatch(current, values, dateKey))
    } else {
      void actions().addTransactions(buildDrafts(values, multiDate ? dateKeys : [dateKey]))
    }
    onDone()
  }

  const remove = () => {
    if (!editingId) return
    setConfirmDelete(false)
    onDone()
    void actions().deleteTransaction(editingId)
  }

  return (
    <form
      id={ids.form}
      className={styles.form}
      onSubmit={(e) => {
        // Also stop the React event: this form can sit inside another form's tree through a portal (search).
        e.preventDefault()
        e.stopPropagation()
        save()
      }}
    >
      {topBar && (
        <SheetTopBar
          leading={
            <button type="button" className={styles.barDelete} onClick={() => setConfirmDelete(true)}>
              삭제
            </button>
          }
          trailing={
            // Submit button of the form (form attribute): Enter in a field still saves. Never truly disabled, so
            // a tap with no amount shows the validation message like the bottom button does.
            <button type="submit" form={ids.form} className={styles.barSave} aria-disabled={!canSave} data-disabled={!canSave || undefined}>
              저장
            </button>
          }
        />
      )}
      {topBar && error && (
        <p ref={errorRef} className={styles.error} role="alert">
          {error}
        </p>
      )}

      <SegmentedControl label="내역 종류" options={TYPE_OPTIONS} value={values.type} onChange={changeType} selectedColor={typeColor} />

      <section className={styles.card} aria-labelledby={ids.amount}>
        <button
          type="button"
          className={styles.amountButton}
          onClick={() => setCalculatorOpen(true)}
          aria-label={`금액 ${formatNumber(values.amount)}원, 계산기 열기`}
        >
          <span className={styles.amountText}>
            <span id={ids.amount} className={styles.caption}>
              금액
            </span>
            <span className={styles.amount} style={{ color }}>
              {formatNumber(values.amount)}원
            </span>
          </span>
          <span className={styles.calcIcon} style={{ background: color }} aria-hidden="true">
            <Calculator size={22} strokeWidth={2.2} />
          </span>
        </button>
        <div className={styles.directRow}>
          <button type="button" className={styles.linkButton} aria-expanded={directInput} onClick={() => setDirectInput((v) => !v)}>
            {directInput ? '직접 입력 닫기' : '직접 입력'}
          </button>
        </div>
        {directInput && (
          <AmountField
            label="금액 직접 입력"
            placeholder="금액을 입력하세요"
            value={values.amount > 0 ? values.amount : null}
            onChange={(v) => update({ amount: v ?? 0 })}
            autoFocus
          />
        )}
      </section>

      <section className={styles.card} aria-labelledby={ids.category}>
        <h3 id={ids.category} className={styles.caption}>
          카테고리 선택
        </h3>
        <div className={styles.categoryGrid} role="group" aria-labelledby={ids.category}>
          {categories.map((category) => {
            const selected = category.key === selectedCategoryKey
            return (
              <button
                key={category.key}
                type="button"
                className={styles.categoryButton}
                aria-pressed={selected}
                onClick={() => update({ category: category.key })}
              >
                <span
                  className={styles.categoryCircle}
                  data-selected={selected || undefined}
                  style={{
                    color: selected ? textOnFill(category.color) : category.color,
                    background: selected ? category.color : `color-mix(in srgb, ${category.color} 12%, transparent)`,
                  }}
                  aria-hidden="true"
                >
                  {createElement(iconForSymbol(category.iconName), { size: 22, strokeWidth: 2.2 })}
                </span>
                <span className={styles.categoryName}>{category.name}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className={styles.card} aria-labelledby={ids.source}>
        <h3 id={ids.source} className={styles.caption}>
          분류
        </h3>
        <ChipRow label="분류 선택" wrap>
          {sources.map((source) => (
            <Chip
              key={source.id}
              label={source.name}
              dotColor={source.colorHex}
              color={source.colorHex}
              selected={values.paymentSourceId === source.id.toLowerCase()}
              onClick={() => update({ paymentSourceId: source.id.toLowerCase() })}
            />
          ))}
          <Chip label="미지정" color={UNASSIGNED_COLOR} selected={!sourceSelected} onClick={() => update({ paymentSourceId: null })} />
        </ChipRow>
        {sources.length === 0 && <p className={styles.hint}>설정에서 생활비, 데이트, 신용카드 같은 분류를 추가할 수 있어요.</p>}
      </section>

      <section className={styles.card}>
        {!editingId && (
          <>
            <div className={styles.toggleRow}>
              <CalendarPlus size={18} className={styles.rowIcon} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span id={ids.multi} className={styles.rowTitle}>
                여러 날짜 한 번에 추가
              </span>
              <Switch
                checked={multiDate}
                labelledBy={ids.multi}
                onChange={(v) => {
                  setMultiDate(v)
                  setError(null)
                }}
              />
            </div>
            <hr className={styles.divider} />
          </>
        )}
        {!editingId && multiDate ? (
          <div className={styles.multi}>
            <span className={styles.caption}>다중 날짜 선택</span>
            <MultiDatePicker
              selected={dateKeys}
              startWeekday={startWeekday}
              initialMonth={parseDayKey(dateKey)}
              onToggle={(key) => {
                setDateKeys((keys) => toggleDateKey(keys, key))
                setError(null)
              }}
            />
            {dateKeys.length > 0 && <span className={styles.count}>선택된 날짜 개수: {dateKeys.length}일</span>}
          </div>
        ) : (
          <div className={styles.dateRow}>
            <span className={styles.dateLabel}>
              <label htmlFor={ids.date} className={styles.rowTitle}>
                날짜 선택
              </label>
              <span id={`${ids.date}-text`} className={styles.rowCaption}>
                {koreanDateAndWeekday(parseDayKey(dateKey))}
              </span>
            </span>
            <input
              id={ids.date}
              type="date"
              lang="ko"
              className={styles.dateInput}
              value={dateKey}
              required
              aria-describedby={`${ids.date}-text`}
              onChange={(e) => {
                if (isDayKey(e.target.value)) setDateKey(e.target.value)
              }}
            />
          </div>
        )}
      </section>

      <section className={styles.card}>
        <h3 className={styles.caption}>추가 정보</h3>
        <div className={styles.memoField}>
          <NotebookPen size={18} aria-hidden="true" className={styles.memoIcon} />
          <label htmlFor={ids.memo} className="visually-hidden">
            메모
          </label>
          <input
            id={ids.memo}
            className={styles.memoInput}
            type="text"
            placeholder="메모를 입력하세요"
            value={values.memo}
            autoComplete="off"
            onChange={(e) => update({ memo: e.target.value })}
          />
        </div>
        <hr className={styles.divider} />
        <div className={styles.toggleRow}>
          <Repeat size={18} className={styles.rowIcon} style={{ color: 'var(--recurring)' }} aria-hidden="true" />
          <span className={styles.rowText}>
            <span id={ids.repeat} className={styles.rowTitle}>
              매달 자동 반복 등록
            </span>
            <span id={ids.repeatCaption} className={styles.rowCaption}>
              매달 같은 날짜에 이 내역을 자동으로 추가해요.
            </span>
          </span>
          <Switch
            checked={values.isRecurring}
            labelledBy={ids.repeat}
            describedBy={ids.repeatCaption}
            tint="var(--recurring)"
            onChange={(v) => update({ isRecurring: v })}
          />
        </div>
      </section>

      {!topBar && error && (
        <p ref={errorRef} className={styles.error} role="alert">
          {error}
        </p>
      )}

      {!topBar && (
        <button
          type="submit"
          className={styles.save}
          aria-disabled={!canSave}
          data-disabled={!canSave || undefined}
        >
          {editingId ? '수정 완료' : '저장하기'}
        </button>
      )}

      {!topBar && editingId && (
        <button type="button" className={styles.delete} onClick={() => setConfirmDelete(true)}>
          <Trash2 size={16} aria-hidden="true" />
          내역 삭제
        </button>
      )}

      {calculatorOpen && (
        <CalculatorPad
          initialAmount={values.amount}
          onClose={() => setCalculatorOpen(false)}
          onDone={(amount) => {
            update({ amount })
            setCalculatorOpen(false)
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title="이 내역을 삭제할까요?"
          message="삭제한 내역은 되돌릴 수 없어요."
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </form>
  )
}

/** Sheet router entry ({ kind: 'form', txId?, date?, recurring? }). */
export function TransactionFormSheet({ sheet, close }: SheetProps<'form'>) {
  return <TransactionFormContent txId={sheet.txId} date={sheet.date} recurring={sheet.recurring === true} onDone={close} />
}

/** Edit form opened on top of another sheet (month list, search). */
export function NestedTransactionForm({ txId, onClose }: { txId: string; onClose: () => void }) {
  return (
    <Sheet title="내역 편집" onClose={onClose}>
      <TransactionFormContent txId={txId} onDone={onClose} />
    </Sheet>
  )
}
