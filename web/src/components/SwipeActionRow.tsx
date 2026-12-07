import { useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import styles from './SwipeActionRow.module.css'

export interface SwipeActionRowProps {
  children: ReactNode
  /** Runs the trailing action (e.g. ask to delete). */
  onAction: () => void
  /** Text of the action revealed by swiping. Default '삭제'. */
  actionLabel?: string
  /** Accessible name of the action buttons, e.g. "식비 12,000원 삭제". */
  actionAriaLabel?: string
}

const ACTION_WIDTH = 76
const SLOP = 8

/**
 * Row with a trailing destructive action: on touch screens swipe left to reveal "삭제" (iOS swipeActions);
 * with a mouse a small trash button appears on hover / keyboard focus.
 */
export function SwipeActionRow({ children, onAction, actionLabel = '삭제', actionAriaLabel }: SwipeActionRowProps) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const gesture = useRef<{ x: number; y: number; base: number; horizontal: boolean | null; id: number } | null>(null)
  const suppressClick = useRef(false)
  const open = offset <= -ACTION_WIDTH / 2

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return
    gesture.current = { x: e.clientX, y: e.clientY, base: offset, horizontal: null, id: e.pointerId }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (g.horizontal === null) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return
      g.horizontal = Math.abs(dx) > Math.abs(dy)
      if (!g.horizontal) {
        gesture.current = null
        return
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // The pointer may already be gone (synthetic or cancelled); dragging still works without capture.
      }
      setDragging(true)
    }
    setOffset(Math.max(-ACTION_WIDTH * 1.25, Math.min(0, g.base + dx)))
  }

  const onPointerEnd = () => {
    const g = gesture.current
    gesture.current = null
    if (!g || !g.horizontal) return
    suppressClick.current = true
    setDragging(false)
    setOffset((current) => (current <= -ACTION_WIDTH / 2 ? -ACTION_WIDTH : 0))
  }

  const onClickCapture = (e: MouseEvent) => {
    // A swipe, or a tap while the action is revealed, only moves the row.
    if (suppressClick.current || offset !== 0) {
      e.preventDefault()
      e.stopPropagation()
      suppressClick.current = false
      if (offset !== 0) setOffset(0)
    }
  }

  const run = () => {
    setOffset(0)
    onAction()
  }

  return (
    <div className={styles.row}>
      <div className={styles.swipeArea}>
        <button
          type="button"
          className={styles.swipeAction}
          aria-label={actionAriaLabel ?? actionLabel}
          tabIndex={open ? 0 : -1}
          aria-hidden={!open}
          style={{ width: ACTION_WIDTH, visibility: offset === 0 && !dragging ? 'hidden' : undefined }}
          onClick={run}
        >
          <Trash2 size={18} aria-hidden="true" />
          <span>{actionLabel}</span>
        </button>
        <div
          className={styles.content}
          style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition: dragging ? 'none' : undefined }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={onClickCapture}
        >
          {children}
        </div>
      </div>
      <button type="button" className={styles.hoverAction} aria-label={actionAriaLabel ?? actionLabel} title={actionLabel} onClick={run}>
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
