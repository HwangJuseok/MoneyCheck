import type { ReactNode } from 'react'
import styles from './ChipGroup.module.css'

export interface ChipProps {
  label: string
  selected: boolean
  onClick: () => void
  /** Background when selected (text turns white). Default: theme accent. */
  color?: string
  /** Small dot before the label (white while selected). */
  dotColor?: string
  /** Icon before the label (e.g. a lucide icon element). */
  icon?: ReactNode
}

/** Toggle chip (aria-pressed). Unselected chips use the surface color. */
export function Chip({ label, selected, onClick, color = 'var(--accent)', dotColor, icon }: ChipProps) {
  return (
    <button
      type="button"
      className={styles.chip}
      aria-pressed={selected}
      style={selected ? { background: color, color: '#fff' } : undefined}
      onClick={onClick}
    >
      {dotColor && <span className={styles.dot} style={{ background: selected ? '#fff' : dotColor }} aria-hidden="true" />}
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.label}>{label}</span>
    </button>
  )
}

export interface ChipRowProps {
  /** Accessible group name. */
  label: string
  children: ReactNode
  /** Wrap onto several lines instead of scrolling horizontally. */
  wrap?: boolean
}

/** Row of chips: horizontally scrolling (iOS ScrollView(.horizontal)) or wrapping. */
export function ChipRow({ label, children, wrap = false }: ChipRowProps) {
  return (
    <div className={styles.row} data-wrap={wrap || undefined} role="group" aria-label={label}>
      {children}
    </div>
  )
}
