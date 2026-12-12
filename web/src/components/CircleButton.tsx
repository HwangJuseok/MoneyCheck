import type { LucideIcon } from 'lucide-react'
import styles from './CircleButton.module.css'

interface CircleButtonProps {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
}

/** 40px round control button (iOS MainView.navigationButton). */
export function CircleButton({ icon: Icon, label, onClick, active }: CircleButtonProps) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      aria-pressed={active}
      data-active={active || undefined}
      onClick={onClick}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
