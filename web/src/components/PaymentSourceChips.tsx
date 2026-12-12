import { ALL_GROUP_KEY, UNASSIGNED_KEY } from '../domain'
import { actions } from '../data/appStore'
import {
  useEffectiveHiddenKeySet,
  useHasUnassigned,
  usePaymentSources,
  useSelectedGroupKey,
  useTabSources,
} from '../data/selectors'
import { openGroupSettings } from './groupSettings'
import styles from './PaymentSourceChips.module.css'

interface ChipProps {
  title: string
  active: boolean
  /** Source color, shown only as the dot (filled while shown, hollow while hidden). */
  dotColor?: string
  /** "전체": the all-toggle — no dot, an accent ring while every chip is shown. */
  variant?: 'all'
  onClick: () => void
}

function Chip({ title, active, dotColor, variant, onClick }: ChipProps) {
  return (
    <button
      type="button"
      className={styles.chip}
      data-active={active || undefined}
      data-variant={variant}
      aria-pressed={active}
      aria-label={`${title} ${active ? '표시 중' : '숨김'}`}
      onClick={onClick}
    >
      {dotColor && (
        <span
          className={styles.dot}
          style={active ? { background: dotColor } : undefined}
          aria-hidden="true"
        />
      )}
      <span className={styles.title}>{title}</span>
    </button>
  )
}

/**
 * Payment-source (분류) filter chips of the current group tab (iOS PaymentSourceFilterBar, contract §4).
 * "전체" tab: every source + "미지정"; group tab: only that group's sources. Hidden when there are no
 * sources at all; a group tab without sources shows a one-line hint that opens group management.
 */
export function PaymentSourceChips() {
  const allSources = usePaymentSources()
  const sources = useTabSources()
  const groupKey = useSelectedGroupKey()
  // H ∩ tabKeys: keys of other tabs and stale keys do not count. "전체" is on only when none of this tab's
  // chips is hidden; tapping it hides this tab's chips, or shows them when any is hidden.
  const hidden = useEffectiveHiddenKeySet()
  const hasUnassigned = useHasUnassigned()
  const isAllTab = groupKey === ALL_GROUP_KEY
  if (allSources.length === 0) return null

  if (sources.length === 0) {
    return (
      <button type="button" className={styles.emptyHint} onClick={openGroupSettings}>
        이 그룹에 분류가 없어요 · <span className={styles.link}>그룹 관리에서 추가해요</span>
      </button>
    )
  }

  // Neutral dot for "미지정" (no source color), so it never reads as the "전체" toggle.
  const unassignedDot = 'var(--rule-strong)'

  return (
    <nav className={styles.bar} aria-label="분류 필터">
      <Chip title="전체" variant="all" active={hidden.size === 0} onClick={() => actions().toggleAllSources()} />
      {sources.map((source) => {
        const key = source.id.toLowerCase()
        return (
          <Chip
            key={key}
            title={source.name}
            dotColor={source.colorHex}
            active={!hidden.has(key)}
            onClick={() => actions().toggleSourceKey(key)}
          />
        )
      })}
      {isAllTab && hasUnassigned && (
        <Chip
          title="미지정"
          dotColor={unassignedDot}
          active={!hidden.has(UNASSIGNED_KEY)}
          onClick={() => actions().toggleSourceKey(UNASSIGNED_KEY)}
        />
      )}
    </nav>
  )
}
