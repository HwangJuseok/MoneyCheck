import { numberRuns } from '../data/numberFont'
import styles from './NumberedText.module.css'

/**
 * Mixed text ("12월", "2026년 12월 12일 토요일", "남은 예산 31,750원") with only its number runs in the 숫자 글꼴
 * (iOS MCNumberedText): digits and signs plus 원 년 월 일 건 만 억 right after them. The rest keeps the
 * surrounding 글자 스타일, so the 일 of 토요일 does not turn into the numeral font. Screen readers get the same text.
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
