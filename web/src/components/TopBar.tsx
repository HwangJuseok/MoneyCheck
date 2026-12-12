import { useId, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronDown, ChevronLeft, ChevronRight, List, Search, Settings } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import { CircleButton } from './CircleButton'
import { MonthPicker } from './MonthPicker'
import { monthDelta, monthPickerTriggerLabel } from './monthPickerLogic'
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
  const [pickerOpen, setPickerOpen] = useState(false)
  const titleRef = useRef<HTMLButtonElement>(null)
  const pickerId = useId()

  const closePicker = (restoreFocus: boolean) => {
    setPickerOpen(false)
    if (restoreFocus) titleRef.current?.focus({ preventScroll: true })
  }

  return (
    <header className={styles.bar}>
      <div className={styles.group}>
        <CircleButton icon={List} label="목록" onClick={onList} active={listActive} />
        <CircleButton icon={ChartNoAxesColumn} label="그래프" onClick={onGraph} active={graphActive} />
      </div>

      <div className={styles.month}>
        <button type="button" className={styles.chevron} aria-label="이전 달" onClick={() => actions().moveMonth(-1)}>
          <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
        <button
          ref={titleRef}
          type="button"
          className={styles.title}
          data-long={title.length > 4 || undefined}
          aria-label={monthPickerTriggerLabel(title)}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen}
          aria-controls={pickerOpen ? pickerId : undefined}
          title="연도와 월 선택 (오늘로 이동: T)"
          onClick={() => setPickerOpen((open) => !open)}
        >
          <span aria-live="polite">
            {/* Numerals one weight lighter than the Korean (design comp D: Futura Medium beside a bold 월). */}
            {title.split(/(\d+)/).map((part, i) =>
              /^\d+$/.test(part) ? (
                <span key={i} className={styles.titleNumber}>
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </span>
          <ChevronDown className={styles.titleChevron} size={18} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <button type="button" className={styles.chevron} aria-label="다음 달" onClick={() => actions().moveMonth(1)}>
          <ChevronRight size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
        {pickerOpen && (
          <MonthPicker
            id={pickerId}
            currentDate={currentDate}
            anchorRef={titleRef}
            onPick={(year, month) => {
              actions().moveMonth(monthDelta(currentDate, year, month))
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

      <div className={styles.group}>
        <CircleButton icon={Search} label="검색" onClick={() => actions().openSheet({ kind: 'search' })} />
        <CircleButton icon={Settings} label="설정" onClick={() => actions().openSheet({ kind: 'settings' })} />
      </div>
    </header>
  )
}
