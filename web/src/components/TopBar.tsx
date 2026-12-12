import { useId, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChartNoAxesColumn, ChevronDown, ChevronLeft, ChevronRight, List, Search, Settings } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import { MonthPicker } from './MonthPicker'
import { monthDelta, monthPickerTriggerLabel } from './monthPickerLogic'
import styles from './TopBar.module.css'
import { monthTitle, splitMonthTitle } from './uiText'

interface TopBarProps {
  onList: () => void
  onGraph: () => void
  listActive?: boolean
  graphActive?: boolean
}

/**
 * Top bar, design 1안 "아이콘만" (iOS MainView.topAppBar / HomeScreenBlocks TopBarMetrics):
 * ‹ 12월 ⌄ › on the left, then four bare icons on the right (검색 · 그래프 · 목록 · 설정).
 */
export function TopBar({ onList, onGraph, listActive, graphActive }: TopBarProps) {
  const currentDate = useApp((s) => s.currentDate)
  const title = monthTitle(currentDate)
  const { year, month } = splitMonthTitle(title)
  const [pickerOpen, setPickerOpen] = useState(false)
  const titleRef = useRef<HTMLButtonElement>(null)
  const pickerId = useId()

  const closePicker = (restoreFocus: boolean) => {
    setPickerOpen(false)
    if (restoreFocus) titleRef.current?.focus({ preventScroll: true })
  }

  return (
    <header className={styles.bar}>
      <div className={styles.month}>
        <button type="button" className={styles.arrow} aria-label="이전 달" onClick={() => actions().moveMonth(-1)}>
          <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
        <button
          ref={titleRef}
          type="button"
          className={styles.title}
          data-long={year ? true : undefined}
          aria-label={monthPickerTriggerLabel(title)}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          aria-controls={pickerOpen ? pickerId : undefined}
          title="연도와 월 선택 (오늘로 이동: T)"
          onClick={() => setPickerOpen((open) => !open)}
        >
          {/* Another year: "2025년 12월" on one line, or the year small above the month on a narrow bar. */}
          <span className={styles.titleText} aria-live="polite">
            {year && (
              <>
                <span className={styles.titleYear}>{year}</span>{' '}
              </>
            )}
            <span className={styles.titleMonth}>{month}</span>
          </span>
          <ChevronDown className={styles.titleChevron} size={16} strokeWidth={2.8} aria-hidden="true" />
        </button>
        <button type="button" className={styles.arrow} aria-label="다음 달" onClick={() => actions().moveMonth(1)}>
          <ChevronRight size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
        {pickerOpen && (
          <MonthPicker
            id={pickerId}
            currentDate={currentDate}
            anchorRef={titleRef}
            onPick={(pickedYear, pickedMonth) => {
              actions().moveMonth(monthDelta(currentDate, pickedYear, pickedMonth))
              closePicker(true)
            }}
            onToday={() => {
              actions().goToday()
              closePicker(true)
            }}
            onClose={closePicker}
          />
        )}
      </div>

      <div className={styles.icons}>
        <IconButton icon={Search} label="검색" onClick={() => actions().openSheet({ kind: 'search' })} />
        <IconButton icon={ChartNoAxesColumn} label="그래프" onClick={onGraph} active={graphActive} />
        <IconButton icon={List} label="목록" onClick={onList} active={listActive} />
        <IconButton icon={Settings} label="설정" onClick={() => actions().openSheet({ kind: 'settings' })} />
      </div>
    </header>
  )
}

interface IconButtonProps {
  icon: LucideIcon
  label: string
  onClick: () => void
  /** Desktop: the right panel is showing this view. */
  active?: boolean
}

/** Bare panel-ink icon (22) in a 40×44 hit area (iOS TopBarIconLabel); active = soft --p-btn capsule behind it. */
function IconButton({ icon: Icon, label, onClick, active }: IconButtonProps) {
  return (
    <button
      type="button"
      className={styles.icon}
      aria-label={label}
      title={label}
      aria-pressed={active}
      data-active={active || undefined}
      onClick={onClick}
    >
      <Icon size={22} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}
