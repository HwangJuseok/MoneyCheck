import { formatNumber } from '../domain'
import styles from './WonAmount.module.css'

/** "3,250,000원" with a smaller 원 (design comp D); `sign` prefixes "+" / "-" (signed list amounts). */
export function WonAmount({ value, sign }: { value: number; sign?: '+' | '-' }) {
  return (
    <>
      {sign}
      {formatNumber(value)}
      <span className={styles.won}>원</span>
    </>
  )
}
