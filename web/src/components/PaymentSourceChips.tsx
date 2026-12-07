import { UNASSIGNED_KEY } from '../domain'
import { actions } from '../data/appStore'
import { useEffectiveHiddenKeySet, useHasUnassigned, usePaymentSources } from '../data/selectors'
import styles from './PaymentSourceChips.module.css'

interface ChipProps {
  title: string
  active: boolean
  activeColor: string
  dotColor?: string
  onClick: () => void
}

function Chip({ title, active, activeColor, dotColor, onClick }: ChipProps) {
  return (
    <button
      type="button"
      className={styles.chip}
      data-active={active || undefined}
      style={active ? { background: activeColor } : undefined}
      aria-pressed={active}
      aria-label={`${title} ${active ? '표시 중' : '숨김'}`}
      onClick={onClick}
    >
      {dotColor && <span className={styles.dot} style={{ background: active ? '#fff' : dotColor }} aria-hidden="true" />}
      {title}
    </button>
  )
}

/** Payment-source filter chips (iOS PaymentSourceFilterBar, contract §4). Hidden when there are no sources. */
export function PaymentSourceChips() {
  const sources = usePaymentSources()
  // Compared against the current chips only: stale keys of deleted sources do not count. "전체" is on only
  // when nothing is hidden; tapping it hides every chip, or shows all when anything is hidden.
  const hidden = useEffectiveHiddenKeySet()
  const hasUnassigned = useHasUnassigned()
  if (sources.length === 0) return null

  const accent = 'var(--accent)'

  return (
    <nav className={styles.bar} aria-label="결제수단 필터">
      <Chip title="전체" active={hidden.size === 0} activeColor={accent} onClick={() => actions().toggleAllSources()} />
      {sources.map((source) => {
        const key = source.id.toLowerCase()
        return (
          <Chip
            key={key}
            title={source.name}
            dotColor={source.colorHex}
            activeColor={source.colorHex}
            active={!hidden.has(key)}
            onClick={() => actions().toggleSourceKey(key)}
          />
        )
      })}
      {hasUnassigned && (
        <Chip
          title="미지정"
          activeColor={accent}
          active={!hidden.has(UNASSIGNED_KEY)}
          onClick={() => actions().toggleSourceKey(UNASSIGNED_KEY)}
        />
      )}
    </nav>
  )
}
