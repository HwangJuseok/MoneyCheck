import { ChartColumn, ChevronLeft, ChevronRight, List, Search, Settings } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import { CircleButton } from './CircleButton'
import styles from './TopBar.module.css'
import { monthTitle } from './uiText'

interface TopBarProps {
  onList: () => void
  onGraph: () => void
  listActive?: boolean
  graphActive?: boolean
}

export function TopBar({ onList, onGraph, listActive, graphActive }: TopBarProps) {
  const currentDate = useApp((s) => s.currentDate)
  const title = monthTitle(currentDate)

  return (
    <header className={styles.bar}>
      <div className={styles.group}>
        <CircleButton icon={List} label="목록" onClick={onList} active={listActive} />
        <CircleButton icon={ChartColumn} label="그래프" onClick={onGraph} active={graphActive} />
      </div>

      <div className={styles.month}>
        <button type="button" className={styles.chevron} aria-label="이전 달" onClick={() => actions().moveMonth(-1)}>
          <ChevronLeft size={16} strokeWidth={3} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.title}
          aria-label={`${title}, 오늘 날짜로 이동`}
          title="오늘 날짜로 이동 (T)"
          onClick={() => actions().goToday()}
        >
          <span aria-live="polite">{title}</span>
        </button>
        <button type="button" className={styles.chevron} aria-label="다음 달" onClick={() => actions().moveMonth(1)}>
          <ChevronRight size={16} strokeWidth={3} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.group}>
        <CircleButton icon={Search} label="검색" onClick={() => actions().openSheet({ kind: 'search' })} />
        <CircleButton icon={Settings} label="설정" onClick={() => actions().openSheet({ kind: 'settings' })} />
      </div>
    </header>
  )
}
