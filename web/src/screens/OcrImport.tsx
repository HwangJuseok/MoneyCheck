import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Check, ImagePlus, Plus, ScanText } from 'lucide-react'
import { defaultPaymentSourceIdForTab, formatNumber, koreanDateAndWeekday, parseDayKey } from '../domain'
import { useAgeGate } from '../data/ageGate'
import { actions, appMode, useApp } from '../data/appStore'
import { currentSession } from '../data/auth'
import { aiConsent, aiConsentDecision, useAiConsent, type AiConsentChoice } from '../data/consent'
import { UPGRADE_NOTICE, VIEW_PLANS_BUTTON } from '../billing/plans'
import { paymentsEnabled } from '../data/payments'
import { analyzeWithCloud, cloudFallbackNotice, isConsentRequiredError, isUpgradeError, type CloudRunContext } from '../ocr/cloud'
import { getWorker } from '../ocr/engine'
import { analyzeImage } from '../ocr/pipeline'
import { useOcrStatus } from '../ocr/status'
import type { SheetProps } from '../sheets/types'
import { AiConsentDialog } from './AiConsentDialog'
import { OcrEditDialog } from './OcrImportEdit'
import { draftsFromItems, itemFromResult, MAX_IMAGES, typeColorVar, type OcrItem } from './OcrImport.logic'
import styles from './OcrImport.module.css'

type Stage =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'cloud'; index: number; total: number }
  | { kind: 'analyzing'; index: number; total: number }

interface Thumb {
  id: string
  url: string
}

const NOT_RECOGNIZED = '날짜나 금액을 인식하지 못했어요. 더 선명한 사진을 선택해 주세요.'
const ENGINE_FAILED = '인식 데이터를 준비하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
const PRIVACY = '사진은 이 기기 안에서만 분석돼요'
const PRIVACY_CLOUD = '사진은 내역 인식에만 쓰이고 저장되지 않아요'
const CONSENT_SAVE_FAILED = '동의를 저장하지 못해 기기 안에서 인식했어요'

/**
 * Receipt / card-history import (iOS OCRImportView). Signed in (Supabase mode): photos are read by the
 * server (/api/ocr → Claude), falling back to on-device Tesseract on any failure. Demo mode: on-device only.
 * The AI path needs the user's consent (data/consent.ts): asked once before the first cloud call;
 * "기기 안에서만 읽기" on this device keeps every photo on-device.
 */
export function OcrImportSheet({ close }: SheetProps<'ocr'>) {
  const signedIn = useApp((s) => s.auth === 'signedIn')
  const cloudAvailable = appMode === 'supabase' && signedIn
  const ownDeclined = useAiConsent((s) => aiConsentDecision(s.record, s.declined) === 'declined')
  // Child account: the guardian's choice decides (no consent sheet for the child).
  const childAi = useAgeGate((s) => (s.status === 'child' ? s.child?.aiConsent === true : null))
  const consentDeclined = childAi === null ? ownDeclined : !childAi
  const cloudLikely = cloudAvailable && !consentDeclined
  const privacy = cloudLikely ? PRIVACY_CLOUD : PRIVACY
  const [thumbs, setThumbs] = useState<Thumb[]>([])
  const [items, setItems] = useState<OcrItem[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** Free plan hit its monthly AI limit (429 upgrade: true); only with VITE_PAYMENTS_ENABLED=1. */
  const [upgrade, setUpgrade] = useState(false)
  const [editing, setEditing] = useState<OcrItem | null>(null)
  const [asking, setAsking] = useState(false)
  const consentAnswer = useRef<((choice: AiConsentChoice) => void) | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const runId = useRef(0)
  const urls = useRef<string[]>([])

  // On-device only: start the worker while the user is still picking photos (downloads the data first if
  // needed). With the AI path the worker starts only on fallback.
  useEffect(() => {
    if (!cloudLikely) void getWorker().catch(() => undefined)
  }, [cloudLikely])

  useEffect(() => {
    const run = runId
    const objectUrls = urls
    const answer = consentAnswer
    return () => {
      run.current++
      objectUrls.current.forEach((u) => URL.revokeObjectURL(u))
      answer.current?.('cancel')
      answer.current = null
    }
  }, [])

  /** Shows the consent sheet and waits for the answer (used by aiConsent.ensure). */
  const askConsent = () =>
    new Promise<AiConsentChoice>((resolve) => {
      consentAnswer.current = resolve
      setAsking(true)
    })

  const answerConsent = (choice: AiConsentChoice) => {
    const resolve = consentAnswer.current
    consentAnswer.current = null
    setAsking(false)
    resolve?.(choice)
  }

  const clearPhotos = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u))
    urls.current = []
    setThumbs([])
  }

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
    setUpgrade(false)

    const s = actions()
    const defaultDate = s.selectedDate
    const sourceId = defaultPaymentSourceIdForTab(
      s.hiddenPaymentSourceKeys,
      s.paymentSources,
      s.paymentGroups,
      s.selectedGroupKey,
      s.prefs.lastPaymentSourceID,
    )
    const parsed: OcrItem[] = []

    // 1) AI (server). The first failure switches this and the remaining photos to on-device OCR.
    const local: Blob[] = []
    let fellBack = false
    let fallbackNotice = ''
    let upgradeOffered = false
    let useCloud = cloudAvailable
    if (useCloud) {
      // AI consent first: granted → cloud; declined on this device → on-device; otherwise ask.
      setStage({ kind: 'preparing' })
      const step = childAi === null ? await aiConsent.ensure(askConsent) : childAi ? 'cloud' : 'local'
      if (id !== runId.current) return
      if (step === 'cancel') {
        setStage({ kind: 'idle' })
        setNotice(null)
        clearPhotos()
        return
      }
      if (step !== 'cloud') useCloud = false
      if (step === 'saveFailed') {
        fellBack = true
        fallbackNotice = CONSENT_SAVE_FAILED
      }
    }
    if (useCloud) {
      const ctx: CloudRunContext = {
        customDefs: s.categories,
        sources: s.paymentSources,
        defaultSourceId: sourceId,
        selectedDate: defaultDate,
        today: new Date(),
        getToken: async () => (await currentSession())?.access_token ?? null,
      }
      for (let i = 0; i < files.length; i++) {
        if (id !== runId.current) return
        if (fellBack) {
          local.push(files[i])
          continue
        }
        setStage({ kind: 'cloud', index: i + 1, total: files.length })
        try {
          parsed.push(...(await analyzeWithCloud(files[i], ctx)))
        } catch (cloudError) {
          if (isConsentRequiredError(cloudError)) aiConsent.markRequired()
          if (isUpgradeError(cloudError) && paymentsEnabled()) upgradeOffered = true
          fellBack = true
          fallbackNotice = cloudFallbackNotice(cloudError)
          local.push(files[i])
        }
      }
    } else {
      local.push(...files)
    }

    // 2) On-device Tesseract for whatever is left.
    if (local.length > 0) {
      if (id !== runId.current) return
      setStage({ kind: 'preparing' })
      let ready = true
      try {
        await getWorker()
      } catch {
        ready = false
      }
      if (id !== runId.current) return
      if (!ready && parsed.length === 0) {
        setStage({ kind: 'idle' })
        setError(ENGINE_FAILED)
        return
      }
      for (let i = 0; ready && i < local.length; i++) {
        if (id !== runId.current) return
        setStage({ kind: 'analyzing', index: i + 1, total: local.length })
        try {
          const out = await analyzeImage(local[i], defaultDate)
          parsed.push(...out.results.map((r) => itemFromResult(r, sourceId)))
        } catch {
          // Unreadable image: skip it like iOS does.
        }
      }
    }

    if (id !== runId.current) return
    setItems(parsed)
    setStage({ kind: 'idle' })
    setUpgrade(upgradeOffered)
    if (fellBack) actions().showToast(fallbackNotice)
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
      {upgrade && !busy && (
        <div className={styles.upgrade} role="note">
          <p className={styles.upgradeText}>{UPGRADE_NOTICE}</p>
          {/* Opening settings replaces this sheet, so offer it only when no recognized items would be lost. */}
          {items.length === 0 && (
            <button type="button" className={styles.upgradeButton} onClick={() => actions().openSheet({ kind: 'settings', page: 'plan' })}>
              {VIEW_PLANS_BUTTON}
            </button>
          )}
        </div>
      )}

      {busy ? (
        <Progress stage={stage} privacy={privacy} />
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
          <p className={styles.privacy}>{privacy}</p>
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
          <p className={styles.privacy}>{privacy}</p>
        </section>
      )}

      {items.length > 0 && !busy && (
        <div className={styles.footer}>
          <button type="button" className={styles.saveButton} disabled={selectedCount === 0} onClick={save}>
            {selectedCount}개 내역 선택하여 추가하기
          </button>
        </div>
      )}

      {asking && <AiConsentDialog onChoose={answerConsent} />}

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

function Progress({ stage, privacy }: { stage: Stage; privacy: string }) {
  const phase = useOcrStatus((s) => s.phase)
  const progress = useOcrStatus((s) => s.progress)
  const downloading = stage.kind === 'preparing' && phase === 'downloading'
  const percent = Math.round(progress * 100)
  const label =
    stage.kind === 'cloud'
      ? `AI가 사진을 읽는 중 (${stage.index}/${stage.total})`
      : stage.kind === 'analyzing'
        ? `사진 분석 중 (${stage.index}/${stage.total})`
        : downloading
          ? `인식 데이터 내려받는 중 ${percent}%`
          : '인식 준비 중…'
  const value = stage.kind === 'analyzing' || stage.kind === 'cloud' ? (stage.index - 0.5) / stage.total : downloading ? progress : null

  return (
    <div className={styles.progress} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <p className={styles.progressLabel}>{label}</p>
      <div className={styles.bar} aria-hidden="true">
        <span className={styles.barFill} data-indeterminate={value === null || undefined} style={value === null ? undefined : { width: `${Math.max(4, value * 100)}%` }} />
      </div>
      <p className={styles.privacy}>{downloading ? '처음 한 번만 내려받고, 다음부터는 바로 시작해요' : privacy}</p>
    </div>
  )
}
