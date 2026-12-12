import { createElement, useId, useMemo, useRef, useState } from 'react'
import { Search, SearchX } from 'lucide-react'
import { dayKey, isDayKey, startOfMonth, UNASSIGNED_KEY } from '../domain'
import { useApp } from '../data/appStore'
import { useAllTransactions, useCategoryResolver, usePaymentSourceMap, usePaymentSources } from '../data/selectors'
import { AmountField } from '../components/AmountField'
import { Chip, ChipRow } from '../components/ChipGroup'
import { iconForSymbol } from '../components/icons'
import { Switch } from '../components/Switch'
import { TransactionRow } from '../components/TransactionRow'
import { searchCategories, searchTransactions, type SearchCriteria } from './SearchSheet.logic'
import { NestedTransactionForm } from './TransactionForm'
import styles from './SearchSheet.module.css'

/** 미지정 chip fill (display only, never stored): ink-soft, a neutral theme token. */
const UNASSIGNED_COLOR = 'var(--text-secondary)'

function toggle(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]
}

/** Filter & search (iOS SearchView) + payment-source condition (contract §4). */
export function SearchContent() {
  const [query, setQuery] = useState('')
  const [customDate, setCustomDate] = useState(false)
  const [startKey, setStartKey] = useState(() => dayKey(startOfMonth(new Date())))
  const [endKey, setEndKey] = useState(() => dayKey(new Date()))
  const [min, setMin] = useState<number | null>(null)
  const [max, setMax] = useState<number | null>(null)
  const [categoryKeys, setCategoryKeys] = useState<string[]>([])
  const [sourceKeys, setSourceKeys] = useState<string[]>([])
  /** Conditions of the last search; results are recomputed from them whenever data changes. */
  const [criteria, setCriteria] = useState<SearchCriteria | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const resultsRef = useRef<HTMLElement>(null)

  const customDefs = useApp((s) => s.categories)
  const theme = useApp((s) => s.prefs.theme)
  const rawSources = useApp((s) => s.paymentSources)
  const sources = usePaymentSources()
  const sourceMap = usePaymentSourceMap()
  const all = useAllTransactions()
  const resolve = useCategoryResolver()
  const categories = useMemo(() => searchCategories(customDefs, theme), [customDefs, theme])
  const results = useMemo(
    () => (criteria ? searchTransactions(all, criteria, resolve, rawSources) : []),
    [criteria, all, resolve, rawSources],
  )
  const id = useId()

  const search = () => {
    setCriteria({
      query,
      range: customDate ? { startKey, endKey } : null,
      min,
      max,
      categoryKeys,
      sourceKeys,
    })
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }))
  }

  return (
    <form
      className={styles.root}
      onSubmit={(e) => {
        e.preventDefault()
        search()
      }}
    >
      <section className={styles.section}>
        <label htmlFor={`${id}-q`} className={styles.title}>
          메모 검색
        </label>
        <span className={styles.queryField}>
          <Search size={18} aria-hidden="true" />
          <input
            id={`${id}-q`}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="검색어를 입력하세요(예: 점심, 월급)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
      </section>

      <section className={styles.section}>
        <div className={styles.titleRow}>
          <span id={`${id}-date`} className={styles.title}>
            날짜 선택
          </span>
          <Switch checked={customDate} onChange={setCustomDate} labelledBy={`${id}-date`} />
        </div>
        {customDate ? (
          <div className={styles.box}>
            <label className={styles.dateRow}>
              <span>시작일</span>
              <input type="date" lang="ko" value={startKey} onChange={(e) => isDayKey(e.target.value) && setStartKey(e.target.value)} />
            </label>
            <label className={styles.dateRow}>
              <span>종료일</span>
              <input type="date" lang="ko" value={endKey} onChange={(e) => isDayKey(e.target.value) && setEndKey(e.target.value)} />
            </label>
          </div>
        ) : (
          <p className={styles.box} data-muted>
            전체 기간 대상 검색
          </p>
        )}
      </section>

      <section className={styles.section}>
        <span className={styles.title}>금액 범위 설정</span>
        <div className={styles.amountRow}>
          <AmountField label="최소 금액" placeholder="최소 금액" value={min} onChange={setMin} />
          <span className={styles.tilde} aria-hidden="true">
            ~
          </span>
          <AmountField label="최대 금액" placeholder="최대 금액" value={max} onChange={setMax} />
        </div>
      </section>

      <section className={styles.section}>
        <span className={styles.title}>카테고리 다중 선택</span>
        <ChipRow label="카테고리 다중 선택" wrap>
          {categories.map((c) => (
            <Chip
              key={c.key}
              label={c.name}
              color={c.color}
              icon={createElement(iconForSymbol(c.iconName), { size: 13, strokeWidth: 2.4 })}
              selected={categoryKeys.includes(c.key)}
              onClick={() => setCategoryKeys((keys) => toggle(keys, c.key))}
            />
          ))}
        </ChipRow>
      </section>

      {sources.length > 0 && (
        <section className={styles.section}>
          <span className={styles.title}>분류 다중 선택</span>
          <ChipRow label="분류 다중 선택" wrap>
            {sources.map((s) => {
              const key = s.id.toLowerCase()
              return (
                <Chip
                  key={key}
                  label={s.name}
                  color={s.colorHex}
                  dotColor={s.colorHex}
                  selected={sourceKeys.includes(key)}
                  onClick={() => setSourceKeys((keys) => toggle(keys, key))}
                />
              )
            })}
            <Chip
              label="미지정"
              color={UNASSIGNED_COLOR}
              selected={sourceKeys.includes(UNASSIGNED_KEY)}
              onClick={() => setSourceKeys((keys) => toggle(keys, UNASSIGNED_KEY))}
            />
          </ChipRow>
        </section>
      )}

      <hr className={styles.divider} />

      <section ref={resultsRef} className={styles.results} aria-labelledby={`${id}-results`} aria-live="polite">
        <h3 id={`${id}-results`} className={styles.resultsTitle}>
          검색 결과 ({results.length}건)
        </h3>
        {results.length === 0 ? (
          <div className={styles.noResults}>
            <SearchX size={40} aria-hidden="true" />
            <span>{criteria ? '일치하는 결과가 없어요.' : '원하는 조건으로 검색해 보세요.'}</span>
          </div>
        ) : (
          <ul className={styles.list}>
            {results.map((tx) => (
              <li key={tx.id} className={styles.item}>
                <TransactionRow
                  transaction={tx}
                  category={resolve(tx.category)}
                  source={tx.paymentSourceId ? sourceMap.get(tx.paymentSourceId.toLowerCase()) : null}
                  onClick={() => setEditingId(tx.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className={styles.searchBar}>
        <button type="submit" className={styles.searchButton}>
          <Search size={18} strokeWidth={2.6} aria-hidden="true" />
          조건으로 검색하기
        </button>
      </div>

      {editingId && (
        <NestedTransactionForm
          txId={editingId}
          onClose={() => {
            setEditingId(null)
            // Re-run with the same conditions so edits / deletions are reflected (iOS onDismiss refresh).
            setCriteria((c) => (c ? { ...c } : c))
          }}
        />
      )}
    </form>
  )
}

/** Sheet router entry ({ kind: 'search' }). */
export function SearchSheet() {
  return <SearchContent />
}
