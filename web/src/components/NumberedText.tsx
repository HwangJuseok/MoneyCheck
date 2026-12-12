import { numberRuns } from '../data/numberRuns'
import styles from './NumberedText.module.css'

/**
 * Mixed text ("12월", "2026년 12월 12일 토요일", "남은 예산 31,750원") with its number runs marked (iOS MCNumberedText):
 * digits and signs plus 원 년 월 일 건 만 억 right after them get the number stack (--font-amount, now the 글꼴 itself)
 * with tabular digits. Screen readers get the same text.
 */
export function NumberedText({ text }: { text: string }) {
  return (
    <>
      {numberRuns(text).map((run, i) =>
        run.isNumber ? (
          <span key={i} className={styles.num}>
            {run.text}
          </span>
        ) : (
          run.text
        ),
      )}
    </>
  )
}
