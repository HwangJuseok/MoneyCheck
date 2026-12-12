import { Pencil, ScanText } from 'lucide-react'
import { dayKey } from '../domain'
import { actions } from '../data/appStore'
import { useOcrStatus } from '../ocr/status'
import styles from './Fabs.module.css'

/** Contract §2 leaves web OCR pending user confirmation; flip to false to hide the OCR button. */
const SHOW_OCR = true

const RING_R = 23
const RING_C = 2 * Math.PI * RING_R

/**
 * Download progress of the OCR recognition data, drawn on the button's edge: an accent arc that grows with
 * the percent (an unknown 0% spins instead). Shown only while downloading; nothing once the data is ready.
 */
function OcrProgressRing({ percent }: { percent: number }) {
  const indeterminate = percent <= 0
  const length = indeterminate ? RING_C * 0.25 : (RING_C * percent) / 100
  return (
    <svg className={styles.ring} data-indeterminate={indeterminate || undefined} viewBox="0 0 48 48" aria-hidden="true">
      <circle
        className={styles.ringArc}
        cx="24"
        cy="24"
        r={RING_R}
        strokeDasharray={`${length} ${RING_C}`}
      />
    </svg>
  )
}

/** Floating action buttons (iOS MainView.floatingActions): 영수증 (secondary, 48) + 내역 추가 (primary, 56). */
export function Fabs() {
  // Progress ring while the OCR recognition data downloads in the background (src/ocr/preload.ts).
  const ocrDownloading = useOcrStatus((st) => st.phase === 'downloading')
  const ocrPercent = useOcrStatus((st) => Math.round(st.progress * 100))
  return (
    <div className={styles.fabs}>
      {SHOW_OCR && (
        <button
          type="button"
          className={`${styles.fab} ${styles.ocr}`}
          aria-label={ocrDownloading ? '영수증 OCR 가져오기 (인식 데이터 내려받는 중)' : '영수증 OCR 가져오기'}
          title={ocrDownloading ? `영수증 OCR 가져오기 (인식 데이터 내려받는 중 ${ocrPercent}%)` : '영수증 OCR 가져오기'}
          onClick={() => actions().openSheet({ kind: 'ocr' })}
        >
          <ScanText size={22} strokeWidth={1.75} aria-hidden="true" />
          {ocrDownloading && <OcrProgressRing percent={ocrPercent} />}
        </button>
      )}
      <button
        type="button"
        className={`${styles.fab} ${styles.add}`}
        aria-label="내역 추가"
        title="내역 추가"
        onClick={() => actions().openSheet({ kind: 'form', date: dayKey(actions().selectedDate) })}
      >
        <Pencil size={24} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}
