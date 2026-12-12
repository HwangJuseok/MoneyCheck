import type { CSSProperties, ReactNode } from 'react'
import { useApp } from '../data/appStore'
import { headerPanelVars } from '../data/headerColors'
import { blocksAfterPanel, summaryInPanel, type HomeBlock, type HomeVisibility } from '../data/homeLayout'
import { useIsDarkScheme } from '../hooks/useColorScheme'
import { Calendar } from './Calendar'
import { Dashboard } from './Dashboard'
import { DayList } from './DayList'
import { GroupTabs } from './GroupTabs'
import styles from './HomeColumn.module.css'
import { PaymentSourceChips } from './PaymentSourceChips'

interface HomeColumnProps {
  /** Block order (첫 화면 구성, data/homeLayout.ts). */
  order: readonly HomeBlock[]
  visibility: HomeVisibility
  /** 주간 달력 layout. */
  weekly: boolean
  weekExpanded: boolean
  onToggleWeek?: () => void
  /** False in the desktop layout, where the selected day's list lives in the right panel. */
  includesDayList: boolean
  /** The top bar drawn at the top of the color panel. */
  topBar: ReactNode
  /** Drawn right under the panel (status banner, demo notice). */
  afterPanel?: ReactNode
  /** Settings preview: no safe-area inset above the panel. */
  preview?: boolean
}

/**
 * Main screen column (iOS HomeColumnView), shared by the main screen and the 첫 화면 구성 preview:
 * the color panel (top bar, group capsules and — when 요약 is the first block — the month summary), then the
 * other blocks in order. A summary that is not first is a band in the same header colors (square corners, full
 * width), not a white card. The payment-source chips always travel with the calendar.
 */
export function HomeColumn({
  order,
  visibility,
  weekly,
  weekExpanded,
  onToggleWeek,
  includesDayList,
  topBar,
  afterPanel,
  preview,
}: HomeColumnProps) {
  const headerColor = useApp((s) => s.prefs.headerColor)
  const dark = useIsDarkScheme()
  const panelVars = headerPanelVars(headerColor, dark) as CSSProperties
  const inPanel = summaryInPanel(order)

  const block = (kind: HomeBlock) => {
    switch (kind) {
      case 'summary':
        return (
          <div key={kind} className={styles.band} data-block={kind} style={panelVars}>
            <Dashboard visibility={visibility} detached />
          </div>
        )
      case 'calendar':
        return (
          <div key={kind} className={styles.calendarBlock} data-block={kind}>
            {visibility.sourceChips && <PaymentSourceChips />}
            <Calendar
              showAmounts={visibility.dayAmounts}
              showSpendCircles={visibility.spendCircles}
              weekly={weekly}
              weekExpanded={weekExpanded}
              onToggleWeek={onToggleWeek}
            />
          </div>
        )
      case 'dayList':
        return (
          <div key={kind} className={styles.dayListBlock} data-block={kind}>
            <DayList />
          </div>
        )
    }
  }

  return (
    <>
      {/* Header panel (design comp D): top bar, group tabs and (요약 first) the month summary on the 상단 색상
          colors, from the very top. */}
      <div
        className={styles.panel}
        data-summary={inPanel || undefined}
        data-preview={preview || undefined}
        style={panelVars}
      >
        {topBar}
        <GroupTabs />
        {inPanel && <Dashboard visibility={visibility} />}
      </div>
      {afterPanel}
      {blocksAfterPanel(order, includesDayList).map(block)}
    </>
  )
}
