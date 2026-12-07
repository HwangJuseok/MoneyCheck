import { Settings2 } from 'lucide-react'
import { ALL_GROUP_KEY } from '../domain'
import { actions } from '../data/appStore'
import { usePaymentGroups, useSelectedGroupKey } from '../data/selectors'
import { openGroupSettings } from './groupSettings'
import styles from './GroupTabs.module.css'

interface TabProps {
  title: string
  selected: boolean
  color: string
  onClick: () => void
}

function Tab({ title, selected, color, onClick }: TabProps) {
  return (
    <button
      type="button"
      role="tab"
      className={styles.tab}
      aria-selected={selected}
      style={selected ? { color: 'var(--on-accent)', background: color } : undefined}
      onClick={onClick}
    >
      {!selected && <span className={styles.dot} style={{ background: color }} aria-hidden="true" />}
      {title}
    </button>
  )
}

/**
 * Group tabs [전체][그룹…] above the payment-source chips (GROUPS_PLAN §3). Rendered only while at least one
 * live group exists, so a household without groups sees the same screen as before.
 */
export function GroupTabs() {
  const groups = usePaymentGroups()
  const selected = useSelectedGroupKey()
  if (groups.length === 0) return null

  return (
    <div className={styles.row}>
      <div className={styles.tabs} role="tablist" aria-label="그룹">
        <Tab
          title="전체"
          selected={selected === ALL_GROUP_KEY}
          color="var(--accent)"
          onClick={() => actions().selectGroupTab(ALL_GROUP_KEY)}
        />
        {groups.map((group) => {
          const key = group.id.toLowerCase()
          return (
            <Tab
              key={key}
              title={group.name}
              selected={selected === key}
              color={group.colorHex}
              onClick={() => actions().selectGroupTab(key)}
            />
          )
        })}
      </div>
      <button type="button" className={styles.manage} onClick={openGroupSettings}>
        <Settings2 size={14} aria-hidden="true" />
        그룹 관리
      </button>
    </div>
  )
}
