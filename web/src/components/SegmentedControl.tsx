import { useRef, type KeyboardEvent } from 'react'
import { textOnFill } from './fillText'
import styles from './SegmentedControl.module.css'

export interface SegmentOption<T extends string> {
  value: T
  label: string
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Accessible name of the group. */
  label: string
  /**
   * Filled style: the selected segment gets this background and a contrasting label (iOS form type selector).
   * Without it the selected segment is a raised pill (iOS segmented picker).
   */
  selectedColor?: (value: T) => string
}

/** Single-choice segmented control (radiogroup; ←/→ move the selection). */
export function SegmentedControl<T extends string>({ options, value, onChange, label, selectedColor }: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    const next = (index + delta + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div className={styles.group} role="radiogroup" aria-label={label} data-variant={selectedColor ? 'filled' : 'pill'}>
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={styles.segment}
            style={
              selected && selectedColor
                ? { background: selectedColor(option.value), color: textOnFill(selectedColor(option.value)) }
                : undefined
            }
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
