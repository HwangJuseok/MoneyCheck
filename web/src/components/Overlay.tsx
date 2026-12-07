import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './Overlay.module.css'

export interface OverlayProps {
  onClose: () => void
  children: ReactNode
  /** 'bottom': bottom sheet on phones, centered card on wider screens. 'center': centered dialog. */
  placement?: 'bottom' | 'center'
  role?: 'dialog' | 'alertdialog'
  /** id of the element that names the overlay, or use `label`. */
  labelledBy?: string
  label?: string
  /** id of the element that describes the overlay. */
  describedBy?: string
  /** Extra keys while this overlay is top-most. Return true when handled (stops the event). */
  onKey?: (e: KeyboardEvent) => boolean | void
  /** Extra class for the panel. */
  className?: string
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

/** Open overlays, oldest first; only the top-most one handles keys. */
const stack: object[] = []

/**
 * A layer above sheets (calculator, confirm dialogs). Keys are caught on window in the capture phase so
 * Esc closes this layer first and never reaches the sheet below. Focus is trapped and restored on close.
 */
export function Overlay({ onClose, children, placement = 'center', role = 'dialog', labelledBy, label, describedBy, onKey, className }: OverlayProps) {
  const panel = useRef<HTMLDivElement>(null)
  const handlers = useRef({ onClose, onKey })

  useEffect(() => {
    handlers.current = { onClose, onKey }
  }, [onClose, onKey])

  useEffect(() => {
    const token = {}
    stack.push(token)
    const previous = document.activeElement as HTMLElement | null
    const node = panel.current
    const first = node?.querySelector<HTMLElement>('[data-autofocus]')
    ;(first ?? node)?.focus({ preventScroll: true })

    const onKeyDown = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token || !node) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        handlers.current.onClose()
        return
      }
      if (e.key === 'Tab') {
        e.stopPropagation()
        const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
        if (items.length === 0) {
          e.preventDefault()
          return
        }
        const firstItem = items[0]
        const lastItem = items[items.length - 1]
        const inside = node.contains(document.activeElement)
        if (e.shiftKey && (!inside || document.activeElement === firstItem || document.activeElement === node)) {
          e.preventDefault()
          lastItem.focus()
        } else if (!e.shiftKey && (!inside || document.activeElement === lastItem)) {
          e.preventDefault()
          firstItem.focus()
        }
        return
      }
      if (handlers.current.onKey?.(e)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      stack.splice(stack.indexOf(token), 1)
      window.removeEventListener('keydown', onKeyDown, true)
      previous?.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div className={styles.root} data-placement={placement}>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className={`${styles.panel}${className ? ` ${className}` : ''}`}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
