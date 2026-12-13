import type { ReactNode } from 'react'
import { actions, useApp } from '../data/appStore'
import type { RightTab } from '../data/store'
import { LazyBoundary } from '../sheets/LazyBoundary'
import { Placeholder } from '../sheets/Placeholder'
import { DayList } from './DayList'
import styles from './RightPanel.module.css'

/**
 * Content slots of the desktop right panel. `day` defaults to the selected-day list; `month` and `graph`
 * show placeholders until a screen is passed in (W4: <RightPanel month={<MonthList/>} graph={<Graph/>} />).
 */
export interface RightPanelSlots {
  day?: ReactNode
  month?: ReactNode
  graph?: ReactNode
}

const TABS: { id: RightTab; label: string }[] = [
  { id: 'day', label: '선택한 날' },
  { id: 'month', label: '월 목록' },
  { id: 'graph', label: '그래프' },
]

export function RightPanel({ day, month, graph }: RightPanelSlots) {
  const tab = useApp((s) => s.rightTab)
  const content =
    tab === 'day' ? (day ?? <DayList />) : tab === 'month' ? (month ?? <Placeholder title="월 목록" />) : (graph ?? <Placeholder title="그래프" />)

  return (
    <aside className={styles.panel} aria-label="상세 패널">
      <div className={styles.tabs} role="tablist" aria-label="패널 보기">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`right-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="right-panel-content"
            className={styles.tab}
            onClick={() => actions().setRightTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id="right-panel-content" role="tabpanel" aria-labelledby={`right-tab-${tab}`} className={styles.content}>
        <LazyBoundary key={tab}>{content}</LazyBoundary>
      </div>
    </aside>
  )
}
