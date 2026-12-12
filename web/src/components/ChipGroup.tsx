import type { ReactNode } from 'react'
import styles from './ChipGroup.module.css'
import { textOnFill } from './fillText'

export interface ChipProps {
  label: string
  selected: boolean
  onClick: () => void
  /** Background when selected (label color is computed for contrast). Default: theme accent. */
  color?: string
  /** Small color dot before the label while unselected; once selected the fill carries the color, so no dot. */
  dotColor?: string
  /** Icon before the label (e.g. a lucide icon element). */
  icon?: ReactNode
}

/** Toggle chip (aria-pressed). Unselected chips use the control (paper-pressed) color. */
export function Chip({ label, selected, onClick, color = 'var(--accent)', dotColor, icon }: ChipProps) {
  const onFill = textOnFill(color)
  return (
    <button
      type="button"
      className={styles.chip}
      aria-pressed={selected}
      style={selected ? { background: color, color: onFill } : undefined}
      onClick={onClick}
    >
      {dotColor && !selected && <span className={styles.dot} style={{ background: dotColor }} aria-hidden="true" />}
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
