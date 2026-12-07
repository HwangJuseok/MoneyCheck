import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Check, ImagePlus, Plus, ScanText } from 'lucide-react'
import { defaultPaymentSourceId, effectiveHiddenKeys, formatNumber, koreanDateAndWeekday, parseDayKey } from '../domain'
import { actions } from '../data/appStore'
import { getWorker } from '../ocr/engine'
import { analyzeImage } from '../ocr/pipeline'
import { useOcrStatus } from '../ocr/status'
import type { SheetProps } from '../sheets/types'
import { OcrEditDialog } from './OcrImportEdit'
import { draftsFromItems, itemFromResult, MAX_IMAGES, typeColorVar, type OcrItem } from './OcrImport.logic'
import styles from './OcrImport.module.css'

type Stage = { kind: 'idle' } | { kind: 'preparing' } | { kind: 'analyzing'; index: number; total: number }

interface Thumb {
  id: string
  url: string
}

const NOT_RECOGNIZED = '날짜나 금액을 인식하지 못했어요. 더 선명한 사진을 선택해 주세요.'
const ENGINE_FAILED = '인식 데이터를 준비하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
const PRIVACY = '사진은 이 기기 안에서만 분석돼요'

/** Receipt / card-history import (iOS OCRImportView). Images are analyzed in the browser only. */
export function OcrImportSheet({ close }: SheetProps<'ocr'>) {
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [items, setItems] = useState<OcrItem[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<OcrItem | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const runId = useRef(0)
  const urls = useRef<string[]>([])

  // Start the worker while the user is still picking photos (downloads the data first if needed).
  useEffect(() => {
    void getWorker().catch(() => undefined)
    const run = runId
    const objectUrls = urls
    return () => {
      run.current++
      objectUrls.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  const busy = stage.kind !== 'idle'
  const selectedCount = items.filter((i) => i.selected).length

  const pick = () => input.current?.click()

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const all = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/') || f.type === '')
    e.target.value = ''
    if (all.length === 0) return
    const files = all.slice(0, MAX_IMAGES)
    setNotice(all.length > MAX_IMAGES ? `사진은 최대 ${MAX_IMAGES}장까지 분석해요. 앞의 ${MAX_IMAGES}장만 사용했어요.` : null)

    const id = ++runId.current
    urls.current.forEach((u) => URL.revokeObjectURL(u))
    urls.current = files.map((f) => URL.createObjectURL(f))
    setThumbs(urls.current.map((url, i) => ({ id: `${id}-${i}`, url })))
    setItems([])
    setError(null)
    setStage({ kind: 'preparing' })

    try {
      await getWorker()
    } catch {
      if (id !== runId.current) return
      setStage({ kind: 'idle' })
      setError(ENGINE_FAILED)
      return
    }

    const s = actions()
    const defaultDate = s.selectedDate
    const sourceId = defaultPaymentSourceId(effectiveHiddenKeys(new Set(s.hiddenPaymentSourceKeys), s.transactions, s.paymentSources), s.paymentSources, s.prefs.lastPaymentSourceID)
    const parsed: OcrItem[] = []
    for (let i = 0; i < files.length; i++) {
      if (id !== runId.current) return
      setStage({ kind: 'analyzing', index: i + 1, total: files.length })
      try {
        const out = await analyzeImage(files[i], defaultDate)
        parsed.push(...out.results.map((r) => itemFromResult(r, sourceId)))
      } catch {
        // Unreadable image: skip it like iOS does.
      }
    }
    if (id !== runId.current) return
    setItems(parsed)
    setStage({ kind: 'idle' })
    if (parsed.length === 0) setError(NOT_RECOGNIZED)
  }

  const toggle = (id: string) => setItems((list) => list.map((i) => (i.id === id ? { ...i, selected: !i.selected } : i)))

  const save = () => {
    const drafts = draftsFromItems(items)
    if (drafts.length === 0) return
    close()
    void actions()
      .addTransactions(drafts)
      .then((created) => {
        if (created) actions().showToast(`${created.length}건을 추가했어요`)
      })
  }

  return (
    <div className={styles.root}>
      <input ref={input} className={styles.fileInput} type="file" accept="image/*" multiple onChange={(e) => void onFiles(e)} tabIndex={-1} aria-hidden="true" />

      <div className={styles.strip} role="group" aria-label="선택한 사진">
        <button type="button" className={styles.addTile} onClick={pick} disabled={busy} aria-label="사진 선택">
          <Plus size={22} strokeWidth={2.6} aria-hidden="true" />
        </button>
        {thumbs.map((t, i) => (
          <img key={t.id} className={styles.thumb} src={t.url} alt={`선택한 사진 ${i + 1}`} />
        ))}
      </div>
      {notice && <p className={styles.notice}>{notice}</p>}

      {busy ? (
        <Progress stage={stage} />
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <ScanText size={40} strokeWidth={1.8} />
          </span>
          <p className={styles.emptyTitle}>영수증 또는 카드 내역 사진을 최대 5장 선택해 주세요</p>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <button type="button" className={styles.pickButton} onClick={pick}>
            <ImagePlus size={18} strokeWidth={2.4} aria-hidden="true" />
            사진 선택
          </button>
          <p className={styles.privacy}>{PRIVACY}</p>
        </div>
      ) : (
        <section className={styles.results} aria-labelledby="ocr-results-title">
          <h3 id="ocr-results-title" className={styles.sectionTitle}>
            인식된 내역
          </h3>
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.id} className={styles.item}>
                <button
                  type="button"
                  className={styles.check}
                  role="checkbox"
                  aria-checked={item.selected}
                  aria-label={`${item.memo || '인식된 거래'} 선택`}
                  data-checked={item.selected || undefined}
                  onClick={() => toggle(item.id)}
                >
                  {item.selected && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                </button>
                <div className={styles.itemText}>
                  <span className={styles.itemMemo}>{item.memo || '인식된 거래'}</span>
                  <span className={styles.itemDate}>{koreanDateAndWeekday(parseDayKey(item.date))}</span>
                </div>
                <span className={styles.itemAmount} style={{ color: typeColorVar(item.type) }}>
                  {item.type === '수입' ? '+' : '-'}
                  {formatNumber(item.amount)}원
                </span>
                <button type="button" className={styles.editButton} onClick={() => setEditing(item)}>
                  수정
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.privacy}>{PRIVACY}</p>
        </section>
      )}

      {items.length > 0 && !busy && (
        <div className={styles.footer}>
          <button type="button" className={styles.saveButton} disabled={selectedCount === 0} onClick={save}>
            {selectedCount}개 내역 선택하여 추가하기
          </button>
        </div>
      )}

      {editing && (
        <OcrEditDialog
          item={editing}
          onCancel={() => setEditing(null)}
          onSave={(updated) => {
            setItems((list) => list.map((i) => (i.id === updated.id ? { ...updated, selected: i.selected } : i)))
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function Progress({ stage }: { stage: Stage }) {
  const phase = useOcrStatus((s) => s.phase)
  const progress = useOcrStatus((s) => s.progress)
  const downloading = stage.kind === 'preparing' && phase === 'downloading'
  const percent = Math.round(progress * 100)
  const label =
    stage.kind === 'analyzing'
      ? `사진 분석 중 (${stage.index}/${stage.total})`
      : downloading
        ? `인식 데이터 내려받는 중 ${percent}%`
        : '인식 준비 중…'
  const value = stage.kind === 'analyzing' ? (stage.index - 0.5) / stage.total : downloading ? progress : null

  return (
    <div className={styles.progress} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <p className={styles.progressLabel}>{label}</p>
      <div className={styles.bar} aria-hidden="true">
        <span className={styles.barFill} data-indeterminate={value === null || undefined} style={value === null ? undefined : { width: `${Math.max(4, value * 100)}%` }} />
      </div>
      <p className={styles.privacy}>{downloading ? '처음 한 번만 내려받고, 다음부터는 바로 시작해요' : PRIVACY}</p>
    </div>
  )
}
