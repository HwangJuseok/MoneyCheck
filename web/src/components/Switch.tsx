import styles from './Switch.module.css'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name (use when there is no visible label; otherwise pass labelledBy). */
  label?: string
  labelledBy?: string
  describedBy?: string
  /** Track color when on. Default: theme accent. */
  tint?: string
  id?: string
}

/** iOS-style toggle (role="switch"). */
export function Switch({ checked, onChange, label, labelledBy, describedBy, tint = 'var(--accent)', id }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={styles.switch}
      style={checked ? { background: tint } : undefined}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.knob} aria-hidden="true" />
    </button>
  )
}
