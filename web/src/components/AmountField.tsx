import { formatDigits, parseAmountText } from './amountText'
import styles from './AmountField.module.css'

export interface AmountFieldProps {
  /** null = empty field. */
  value: number | null
  onChange: (value: number | null) => void
  /** Accessible name. */
  label: string
  placeholder?: string
  /** Unit shown at the right edge. Default '원'. */
  suffix?: string
  id?: string
  autoFocus?: boolean
}

/** Numeric text field with comma grouping (iOS SearchView.amountField); accepts digits only. */
export function AmountField({ value, onChange, label, placeholder, suffix = '원', id, autoFocus }: AmountFieldProps) {
  const text = value == null ? '' : formatDigits(String(Math.trunc(Math.max(0, value))))
  return (
    <span className={styles.field}>
      <input
        id={id}
        className={styles.input}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => onChange(parseAmountText(e.target.value))}
      />
      {suffix && (
        <span className={styles.suffix} aria-hidden="true">
          {suffix}
        </span>
      )}
    </span>
  )
}
