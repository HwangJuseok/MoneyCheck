import { ChevronLeft, ChevronRight } from 'lucide-react'
import { NumberedText } from './NumberedText'
import styles from './PeriodNavigator.module.css'

export interface PeriodNavigatorProps {
  title: string
  onPrev: () => void
  onNext: () => void
  prevLabel?: string
  nextLabel?: string
  /** 'md' = bold headline (graph), 'sm' = compact (month list, date picker). */
  size?: 'sm' | 'md'
}

/** ‹ title › navigator (iOS ListView month selector / GraphView period navigator). */
export function PeriodNavigator({ title, onPrev, onNext, prevLabel = '이전', nextLabel = '다음', size = 'sm' }: PeriodNavigatorProps) {
  const iconSize = size === 'md' ? 20 : 16
  return (
    <div className={styles.nav} data-size={size}>
      <button type="button" className={styles.arrow} aria-label={prevLabel} onClick={onPrev}>
        <ChevronLeft size={iconSize} strokeWidth={2} aria-hidden="true" />
      </button>
      <span className={styles.title} aria-live="polite">
        <NumberedText text={title} />
      </span>
      <button type="button" className={styles.arrow} aria-label={nextLabel} onClick={onNext}>
        <ChevronRight size={iconSize} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}
