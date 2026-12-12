import { useCallback, useId, useReducer } from 'react'
import { Delete } from 'lucide-react'
import {
  calculatorReducer,
  calculatorResult,
  formatCalculatorDisplay,
  initCalculator,
  type CalculatorAction,
  type CalculatorOperator,
} from '../domain'
import { textOnFill } from './fillText'
import { Overlay } from './Overlay'
import styles from './CalculatorPad.module.css'

export interface CalculatorPadProps {
  /** Starting amount (its integer part is shown). */
  initialAmount: number
  /** "입력 완료": receives the calculated amount; the caller closes the pad. */
  onDone: (amount: number) => void
  /** Esc / backdrop: closes without changing the amount. */
  onClose: () => void
  /** Background of the "입력 완료" key (default: theme accent). */
  doneColor?: string
}

type KeyKind = 'digit' | 'operator' | 'clear' | 'back' | 'equals' | 'done'

interface KeyDef {
  text: string
  label: string
  kind: KeyKind
  action?: CalculatorAction
  span?: number
}

const op = (o: CalculatorOperator): CalculatorAction => ({ type: 'operator', op: o })
const digit = (d: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00'): KeyDef => ({
  text: d,
  label: d,
  kind: 'digit',
  action: { type: 'digit', value: d },
})

/** iOS CalculatorPad layout. */
const KEYS: KeyDef[] = [
  { text: 'C', label: '모두 지우기', kind: 'clear', action: { type: 'clear' } },
  { text: '÷', label: '나누기', kind: 'operator', action: op('/') },
  { text: '×', label: '곱하기', kind: 'operator', action: op('*') },
  { text: '⌫', label: '한 글자 지우기', kind: 'back', action: { type: 'backspace' } },
  digit('7'),
  digit('8'),
  digit('9'),
  { text: '−', label: '빼기', kind: 'operator', action: op('-') },
  digit('4'),
  digit('5'),
  digit('6'),
  { text: '+', label: '더하기', kind: 'operator', action: op('+') },
  digit('1'),
  digit('2'),
  digit('3'),
  { text: '=', label: '계산하기', kind: 'equals', action: { type: 'equals' } },
  { ...digit('0'), span: 2 },
  digit('00'),
  { text: '입력 완료', label: '입력 완료', kind: 'done' },
]

const KEYBOARD_OPERATORS: Record<string, CalculatorOperator> = {
  '+': '+',
  '-': '-',
  '*': '*',
  x: '*',
  X: '*',
  '/': '/',
}

/** "1500 * " → "1,500 ×" for the expression line. */
function prettyExpression(expression: string): string {
  const [left, operator] = expression.trim().split(' ')
  if (!left) return ''
  const symbol = operator === '*' ? '×' : operator === '/' ? '÷' : operator === '-' ? '−' : (operator ?? '')
  return `${formatCalculatorDisplay(left)} ${symbol}`.trim()
}

/**
 * Amount calculator (iOS CalculatorPad) shown as a bottom sheet above the current sheet.
 * Physical keys: digits, + - * / x, = calculates, Enter = 입력 완료, Backspace, Delete / C clears, Esc closes.
 */
export function CalculatorPad({ initialAmount, onDone, onClose, doneColor }: CalculatorPadProps) {
  const [state, dispatch] = useReducer(calculatorReducer, initialAmount, initCalculator)
  const titleId = useId()

  const finish = useCallback(() => onDone(calculatorResult(state)), [onDone, state])

  const onKey = useCallback(
    (e: KeyboardEvent): boolean => {
      if (e.altKey || e.ctrlKey || e.metaKey) return false
      if (/^[0-9]$/.test(e.key)) {
        dispatch({ type: 'digit', value: e.key as '0' })
        return true
      }
      const operator = KEYBOARD_OPERATORS[e.key]
      if (operator) {
        dispatch(op(operator))
        return true
      }
      switch (e.key) {
        case 'Enter':
          finish()
          return true
        case '=':
          dispatch({ type: 'equals' })
          return true
        case 'Backspace':
          dispatch({ type: 'backspace' })
          return true
        case 'Delete':
        case 'c':
        case 'C':
          dispatch({ type: 'clear' })
          return true
        default:
          return false
      }
    },
    [finish],
  )

  const expression = prettyExpression(state.expression)

  return (
    <Overlay onClose={onClose} placement="bottom" labelledBy={titleId} onKey={onKey} className={styles.pad}>
      <span className={styles.handle} aria-hidden="true" />
      <h2 id={titleId} className="visually-hidden">
        금액 계산기
      </h2>
      <div className={styles.display} aria-live="polite">
        <span className={styles.expression}>{expression || ' '}</span>
        <span className={styles.value}>
          <span className={styles.number}>{formatCalculatorDisplay(state.display)}</span>
          <span className={styles.unit}>원</span>
        </span>
      </div>
      <div className={styles.keys}>
        {KEYS.map((key) => (
          <button
            key={key.text}
            type="button"
            className={styles.key}
            data-kind={key.kind}
            aria-label={key.label}
            style={{
              gridColumn: key.span ? `span ${key.span}` : undefined,
              background: key.kind === 'done' && doneColor ? doneColor : undefined,
              color: key.kind === 'done' && doneColor ? textOnFill(doneColor) : undefined,
            }}
            onClick={() => (key.action ? dispatch(key.action) : finish())}
          >
            {key.kind === 'back' ? <Delete size={22} strokeWidth={1.75} aria-hidden="true" /> : key.text}
          </button>
        ))}
      </div>
    </Overlay>
  )
}
