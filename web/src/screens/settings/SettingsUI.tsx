// Small building blocks for the settings screens (iOS inset-grouped style).

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, type LucideIcon } from 'lucide-react'
import { PALETTE, readableOn } from '../../domain'
import styles from './Settings.module.css'

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')

// ---------------------------------------------------------------------------
// Layout

interface SettingsPageHeaderProps {
  title: string
  onBack: () => void
  backLabel?: string
  action?: ReactNode
}

export function SettingsPageHeader({ title, onBack, backLabel = '설정', action }: SettingsPageHeaderProps) {
  return (
    <div className={styles.pageHeader}>
      <button type="button" className={styles.back} onClick={onBack} aria-label={`${backLabel}(으)로 돌아가기`}>
        <ChevronLeft size={22} strokeWidth={2.4} aria-hidden="true" />
        {backLabel}
      </button>
      <h3 className={styles.pageTitle}>{title}</h3>
      <span style={{ justifySelf: 'end' }}>{action}</span>
    </div>
  )
}

interface SettingsGroupProps {
  title?: ReactNode
  footer?: ReactNode
  /** Padded card for forms instead of a row list. */
  padded?: boolean
  children: ReactNode
  label?: string
}

export function SettingsGroup({ title, footer, padded, children, label }: SettingsGroupProps) {
  const titleId = useId()
  return (
    <section className={styles.group} aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : label}>
      {title && (
        <h4 id={titleId} className={styles.groupTitle}>
          {title}
        </h4>
      )}
      <div className={cx(styles.card, padded && styles.cardPadded)}>{children}</div>
      {footer && <p className={styles.footer}>{footer}</p>}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Rows

interface SettingsRowProps {
  icon?: LucideIcon
  /** Custom leading element (replaces icon). */
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  value?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  /** Renders the row as a link (e.g. /privacy). Ignored when onClick is set. */
  href?: string
  /** Shows a chevron (navigation rows). Defaults to true when onClick / href is set. */
  chevron?: boolean
  disabled?: boolean
  muted?: boolean
  danger?: boolean
  accent?: boolean
  ariaLabel?: string
}

export function SettingsRow({
  icon: Icon,
  leading,
  title,
  subtitle,
  value,
  trailing,
  onClick,
  href,
  chevron,
  disabled,
  muted,
  danger,
  accent,
  ariaLabel,
}: SettingsRowProps) {
  const showChevron = chevron ?? (!!onClick || !!href)
  const content = (
    <>
      {leading ? (
        <span className={styles.rowLeading}>{leading}</span>
      ) : (
        Icon && (
          <span className={styles.rowLeading}>
            <span className={styles.rowIcon} aria-hidden="true">
              <Icon size={18} strokeWidth={2} />
            </span>
          </span>
        )
      )}
      <span className={styles.rowText}>
        <span className={cx(styles.rowTitle, accent && styles.accentText)}>{title}</span>
        {subtitle && <span className={styles.rowSubtitle}>{subtitle}</span>}
      </span>
      {value != null && value !== '' && <span className={styles.rowValue}>{value}</span>}
      {trailing}
      {showChevron && <ChevronRight className={styles.chevron} size={18} strokeWidth={2.4} aria-hidden="true" />}
    </>
  )
  const className = cx(styles.row, (muted || disabled) && styles.muted, danger && styles.danger)
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
        {content}
      </button>
    )
  }
  if (href && !disabled) {
    return (
      <a className={cx(className, styles.rowLink)} href={href} aria-label={ariaLabel}>
        {content}
      </a>
    )
  }
  return (
    <div className={className} aria-label={ariaLabel}>
      {content}
    </div>
  )
}

interface SettingsCheckRowProps {
  title: ReactNode
  selected: boolean
  onSelect: () => void
  leading?: ReactNode
  subtitle?: ReactNode
}

/** Single-choice row with a trailing checkmark (radio semantics). */
export function SettingsCheckRow({ title, selected, onSelect, leading, subtitle }: SettingsCheckRowProps) {
  return (
    <button type="button" role="radio" aria-checked={selected} className={styles.row} onClick={onSelect}>
      {leading && <span className={styles.rowLeading}>{leading}</span>}
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{title}</span>
        {subtitle && <span className={styles.rowSubtitle}>{subtitle}</span>}
      </span>
      {selected && <Check className={styles.check} size={20} strokeWidth={2.8} aria-hidden="true" />}
    </button>
  )
}

interface SettingsToggleProps {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  disabled?: boolean
}

export function SettingsToggle({ checked, onChange, label, disabled }: SettingsToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={styles.switch}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

interface SettingsSegmentedProps<T extends string> {
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  label: string
  labels?: Partial<Record<T, string>>
  /** Use on a surface card (selected segment takes the background color). */
  onSurface?: boolean
}

export function SettingsSegmented<T extends string>({ options, value, onChange, label, labels, onSurface }: SettingsSegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cx(styles.segmented, onSurface && styles.onSurface)}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          className={styles.segment}
          onClick={() => onChange(option)}
        >
          {labels?.[option] ?? option}
        </button>
      ))}
    </div>
  )
}

interface SettingsReorderProps {
  name: string
  canUp: boolean
  canDown: boolean
  onMove: (delta: -1 | 1) => void
}

export function SettingsReorder({ name, canUp, canDown, onMove }: SettingsReorderProps) {
  return (
    <span className={styles.reorder}>
      <button type="button" className={styles.iconButton} disabled={!canUp} onClick={() => onMove(-1)} aria-label={`${name} 위로 이동`}>
        <ChevronUp size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>
      <button type="button" className={styles.iconButton} disabled={!canDown} onClick={() => onMove(1)} aria-label={`${name} 아래로 이동`}>
        <ChevronDown size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </span>
  )
}

export function SettingsColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return (
    <div className={styles.swatches} role="radiogroup" aria-label="색상">
      {PALETTE.map((hex) => {
        const selected = value.toUpperCase() === hex.toUpperCase()
        return (
          <button
            key={hex}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`색상 ${hex}`}
            className={styles.swatch}
            onClick={() => onChange(hex)}
          >
            <span className={styles.swatchFill} style={{ background: hex, color: readableOn(hex) }}>
              {selected && <Check size={15} strokeWidth={3.2} aria-hidden="true" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function SettingsEmpty({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <Icon size={40} strokeWidth={1.6} aria-hidden="true" />
      <p className={styles.emptyTitle}>{title}</p>
      {text && <p className={styles.emptyText}>{text}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Dialogs

/** Open dialogs, innermost last: only the top one handles Escape / Tab. */
const dialogStack: object[] = []

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface SettingsDialogProps {
  title: string
  onClose: () => void
  children?: ReactNode
  message?: ReactNode
  actions: ReactNode
  /** alertdialog for confirmations. */
  alert?: boolean
}

/**
 * Modal card above the settings sheet. Escape closes it (not the sheet), Tab stays inside, focus goes to
 * the first [data-autofocus] element (or the dialog) and returns to the opener on close.
 */
export function SettingsDialog({ title, onClose, children, message, actions, alert }: SettingsDialogProps) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const messageId = useId()
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const token = {}
    dialogStack.push(token)
    const previous = document.activeElement as HTMLElement | null
    const node = ref.current
    const first = node?.querySelector<HTMLElement>('[data-autofocus]')
    ;(first ?? node)?.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token || !node) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        onCloseRef.current()
      } else if (e.key === 'Tab') {
        e.stopPropagation()
        const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
        if (items.length === 0) {
          e.preventDefault()
          return
        }
        const firstItem = items[0]
        const lastItem = items[items.length - 1]
        const active = document.activeElement
        if (e.shiftKey && (active === firstItem || !node.contains(active))) {
          e.preventDefault()
          lastItem.focus()
        } else if (!e.shiftKey && (active === lastItem || !node.contains(active))) {
          e.preventDefault()
          firstItem.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      const index = dialogStack.indexOf(token)
      if (index >= 0) dialogStack.splice(index, 1)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={ref}
        className={styles.dialog}
        role={alert ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        tabIndex={-1}
      >
        <h3 id={titleId} className={styles.dialogTitle}>
          {title}
        </h3>
        {message && (
          <p id={messageId} className={styles.dialogMessage}>
            {message}
          </p>
        )}
        {children && <div className={styles.dialogBody}>{children}</div>}
        <div className={styles.dialogActions}>{actions}</div>
      </div>
    </div>
  )
}

interface SettingsConfirmProps {
  title: string
  message?: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  destructive?: boolean
  busy?: boolean
}

export function SettingsConfirm({ title, message, confirmLabel, onConfirm, onCancel, destructive, busy }: SettingsConfirmProps) {
  return (
    <SettingsDialog
      alert
      title={title}
      message={message}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className={styles.cancelButton} onClick={onCancel} data-autofocus>
            취소
          </button>
          <button
            type="button"
            className={destructive ? styles.destructiveButton : styles.confirmButton}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </>
      }
    />
  )
}

interface SettingsEditorActionsProps {
  onCancel: () => void
  onSave: () => void
  canSave: boolean
  saveLabel?: string
}

export function SettingsEditorActions({ onCancel, onSave, canSave, saveLabel = '저장' }: SettingsEditorActionsProps) {
  return (
    <>
      <button type="button" className={styles.cancelButton} onClick={onCancel}>
        취소
      </button>
      <button type="button" className={styles.confirmButton} onClick={onSave} disabled={!canSave}>
        {saveLabel}
      </button>
    </>
  )
}
