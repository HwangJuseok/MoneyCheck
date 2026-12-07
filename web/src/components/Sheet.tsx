import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { PHONE_QUERY } from '../hooks/useMediaQuery'
import styles from './Sheet.module.css'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** Extra buttons on the right of the title bar. */
  actions?: ReactNode
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
const DRAG_CLOSE_PX = 110

/** Open sheets, oldest first. Only the top-most sheet reacts to Esc / Tab (a sheet may open another sheet). */
const openSheets: object[] = []

/**
 * Bottom sheet on phones (<768px: slides up, drag handle, drag down to close) and a centered 480px modal
 * on larger screens. Esc and backdrop click close it; focus is trapped inside and restored on close.
 */
export function Sheet({ title, onClose, children, actions }: SheetProps) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const dragStart = useRef<number | null>(null)
  const [dragY, setDragY] = useState(0)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const node = panel.current
    // Content may opt in with [data-autofocus]; otherwise the dialog itself gets focus.
    const first = node?.querySelector<HTMLElement>('[data-autofocus]')
    ;(first ?? node)?.focus({ preventScroll: true })

    const token = {}
    openSheets.push(token)
    const onKey = (e: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== token) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
      } else if (e.key === 'Tab' && node) {
        const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
        if (items.length === 0) return
        const firstItem = items[0]
        const lastItem = items[items.length - 1]
        if (e.shiftKey && document.activeElement === firstItem) {
          e.preventDefault()
          lastItem.focus()
        } else if (!e.shiftKey && document.activeElement === lastItem) {
          e.preventDefault()
          firstItem.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      openSheets.splice(openSheets.indexOf(token), 1)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.({ preventScroll: true })
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent) => {
    // Drag-to-close only for the phone bottom sheet, and never when pressing a button.
    if ((e.target as HTMLElement).closest('button') || !window.matchMedia(PHONE_QUERY).matches) return
    dragStart.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStart.current == null) return
    setDragY(Math.max(0, e.clientY - dragStart.current))
  }
  const onPointerUp = () => {
    if (dragStart.current == null) return
    dragStart.current = null
    if (dragY > DRAG_CLOSE_PX) onClose()
    setDragY(0)
  }

  return createPortal(
    <div className={styles.root}>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: 'none' } : undefined}
      >
        <div
          className={styles.grabber}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className={styles.handle} aria-hidden="true" />
          <div className={styles.titleBar}>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            <div className={styles.titleActions}>
              {actions}
              <button type="button" className={styles.close} aria-label="닫기" onClick={onClose}>
                <X size={18} strokeWidth={2.6} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        <div className={styles.body}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}
