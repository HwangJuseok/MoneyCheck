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
import { textOnFill } from './fillText'
import styles from './PaymentSourceChips.module.css'

interface ChipProps {
  title: string
  active: boolean
  activeColor: string
  dotColor?: string
  onClick: () => void
}

function Chip({ title, active, activeColor, dotColor, onClick }: ChipProps) {
  const onFill = textOnFill(activeColor)
  return (
    <button
      type="button"
      className={styles.chip}
      data-active={active || undefined}
      style={active ? { background: activeColor, color: onFill } : undefined}
      aria-pressed={active}
      aria-label={`${title} ${active ? '표시 중' : '숨김'}`}
      onClick={onClick}
    >
      {dotColor && <span className={styles.dot} style={{ background: active ? onFill : dotColor }} aria-hidden="true" />}
      {title}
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

  const accent = 'var(--accent)'

  return (
    <nav className={styles.bar} aria-label="분류 필터">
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
      {isAllTab && hasUnassigned && (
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
