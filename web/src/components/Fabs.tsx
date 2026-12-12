import { Pencil, ScanText } from 'lucide-react'
import { dayKey } from '../domain'
import { actions } from '../data/appStore'
import { useOcrStatus } from '../ocr/status'
import styles from './Fabs.module.css'

/** Contract §2 leaves web OCR pending user confirmation; flip to false to hide the OCR button. */
const SHOW_OCR = true

/** Floating action buttons (iOS MainView.floatingActions): 영수증 (secondary, 48) + 내역 추가 (primary, 56). */
export function Fabs() {
  // Subtle dot while the OCR recognition data downloads in the background (src/ocr/preload.ts).
  const ocrDownloading = useOcrStatus((st) => st.phase === 'downloading')
  return (
    <div className={styles.fabs}>
      {SHOW_OCR && (
        <button
          type="button"
          className={`${styles.fab} ${styles.ocr}`}
          aria-label={ocrDownloading ? '영수증 OCR 가져오기 (인식 데이터 내려받는 중)' : '영수증 OCR 가져오기'}
          title="영수증 OCR 가져오기"
          onClick={() => actions().openSheet({ kind: 'ocr' })}
        >
          <ScanText size={22} strokeWidth={1.75} aria-hidden="true" />
          {ocrDownloading && <span className={styles.badge} aria-hidden="true" />}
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
