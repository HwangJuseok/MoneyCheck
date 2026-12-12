import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { canStepPickerYear, clampPickerYear, monthCells, stepPickerYear } from './monthPickerLogic'
import styles from './MonthPicker.module.css'

export interface MonthPickerProps {
  id?: string
  /** The month the calendar shows now (highlighted). */
  currentDate: Date
  /** Today; defaults to now. Its month gets a subtle ring. */
  today?: Date
  /** Month tap: 1-based month of the shown year. */
  onPick: (year: number, month: number) => void
  /** "오늘" tap. */
  onToday: () => void
  /** Esc / outside tap. `restoreFocus` is true when focus should go back to the trigger (Esc). */
  onClose: (restoreFocus: boolean) => void
  /** The trigger button: taps on it are not "outside" (it toggles the popup itself). */
  anchorRef?: RefObject<HTMLElement | null>
}

/**
 * Small non-modal popover to pick a year and month (iOS MonthYearPicker): ‹ year › header, 3×4 month grid,
 * and "오늘". Focus moves to the shown month on open; Esc or a tap outside closes it.
 */
export function MonthPicker({ id, currentDate, today = new Date(), onPick, onToday, onClose, anchorRef }: MonthPickerProps) {
  const panel = useRef<HTMLDivElement>(null)
  const [year, setYear] = useState(() => clampPickerYear(currentDate.getFullYear(), today))
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const node = panel.current
    const first = node?.querySelector<HTMLElement>('[aria-pressed="true"]')
    ;(first ?? node)?.focus({ preventScroll: true })

    const isInside = (target: EventTarget | null) =>
      target instanceof Node && (!!node?.contains(target) || !!anchorRef?.current?.contains(target))
    const onPointerDown = (e: PointerEvent) => {
      if (!isInside(e.target)) onCloseRef.current(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onCloseRef.current(true)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [anchorRef])

  // Keys typed inside the popup stay here: the main screen's ←/→/T shortcuts must not move the calendar.
  const onPanelKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Escape') e.stopPropagation()
  }

  // Tabbing out of the popup closes it (focus already went elsewhere, so it is not pulled back).
  const onPanelBlur = (e: FocusEvent) => {
    const next = e.relatedTarget
    if (!next || panel.current?.contains(next) || anchorRef?.current?.contains(next)) return
    onCloseRef.current(false)
  }

  // At the end of the range the tapped arrow becomes disabled and would drop focus to the page;
  // keep it in the popup so Esc and the key guard still apply.
  const stepYear = (delta: -1 | 1) => {
    const next = stepPickerYear(year, delta, today)
    setYear(next)
    if (!canStepPickerYear(next, delta, today)) panel.current?.focus({ preventScroll: true })
  }

  const cells = monthCells(year, currentDate, today)

  return (
    <div
      ref={panel}
      id={id}
      className={styles.popover}
      role="dialog"
      aria-label="연도와 월 선택"
      tabIndex={-1}
      onKeyDown={onPanelKeyDown}
      onBlur={onPanelBlur}
    >
      <div className={styles.header}>
        <button
          type="button"
          className={styles.arrow}
          aria-label="이전 연도"
          disabled={!canStepPickerYear(year, -1, today)}
          onClick={() => stepYear(-1)}
        >
          <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <span className={styles.year} aria-live="polite">
          {year}년
        </span>
        <button
          type="button"
          className={styles.arrow}
          aria-label="다음 연도"
          disabled={!canStepPickerYear(year, 1, today)}
          onClick={() => stepYear(1)}
        >
          <ChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.grid}>
        {cells.map((cell) => (
          <button
            key={cell.month}
            type="button"
            className={styles.month}
            aria-label={cell.ariaLabel}
            aria-pressed={cell.selected}
            aria-current={cell.isTodayMonth ? 'date' : undefined}
            data-selected={cell.selected || undefined}
            data-today={cell.isTodayMonth || undefined}
            onClick={() => onPick(year, cell.month)}
          >
            {cell.label}
          </button>
        ))}
      </div>

      <button type="button" className={styles.today} onClick={onToday}>
        오늘
      </button>
    </div>
  )
}
