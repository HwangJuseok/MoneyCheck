// Pure port of iOS CalculatorPad logic.

import { formatNumber } from './format'

export type CalculatorOperator = '+' | '-' | '*' | '/'

export interface CalculatorState {
  /** Pending "<left> <op> " (empty when none). */
  expression: string
  /** Number being typed / last result, as text. */
  display: string
}

export type CalculatorAction =
  | { type: 'digit'; value: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' }
  | { type: 'operator'; op: CalculatorOperator }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'equals' }

/** Initial state: shows the existing amount (integer part) or "0". */
export function initCalculator(amount = 0): CalculatorState {
  return { expression: '', display: amount > 0 ? String(Math.trunc(amount)) : '0' }
}

/** Swift Double(String) ?? 0 */
function parseDouble(text: string): number {
  if (text.trim() === '' || text !== text.trim()) return 0
  const n = Number(text)
  return Number.isFinite(n) ? n : 0
}

/** Swift String(format: "%.1f") — exact ties round half to even. */
function formatOneDecimal(value: number): string {
  const scaled = value * 10
  const frac = Math.abs(scaled % 1)
  if (frac === 0.5) {
    const floor = Math.floor(scaled)
    const rounded = floor % 2 === 0 ? floor : floor + 1
    return (rounded / 10).toFixed(1)
  }
  return value.toFixed(1)
}

function formatResult(result: number): string {
  if (result % 1 === 0) return String(Math.trunc(result) || 0)
  return formatOneDecimal(result)
}

function calculate(state: CalculatorState): CalculatorState {
  if (state.expression === '') return state
  const parts = state.expression.split(' ').filter((p) => p.length > 0)
  if (parts.length < 2) return state
  const first = parseDouble(parts[0])
  const op = parts[1]
  const second = parseDouble(state.display)
  let result: number
  switch (op) {
    case '+':
      result = first + second
      break
    case '-':
      result = first - second
      break
    case '*':
      result = first * second
      break
    case '/':
      result = second !== 0 ? first / second : 0
      break
    default:
      result = second
  }
  return { expression: '', display: formatResult(result) }
}

export function calculatorReducer(state: CalculatorState, action: CalculatorAction): CalculatorState {
  switch (action.type) {
    case 'digit': {
      if (state.display === '0') {
        return action.value === '00' ? state : { ...state, display: action.value }
      }
      return { ...state, display: state.display + action.value }
    }
    case 'operator': {
      const calculated = calculate(state)
      return { expression: `${calculated.display} ${action.op} `, display: '0' }
    }
    case 'backspace': {
      const chars = Array.from(state.display)
      return { ...state, display: chars.length > 1 ? chars.slice(0, -1).join('') : '0' }
    }
    case 'clear':
      return { expression: '', display: '0' }
    case 'equals':
      return calculate(state)
  }
}

/** "입력 완료": calculates the pending expression and returns the amount (Double(displayText) ?? 0). */
export function calculatorResult(state: CalculatorState): number {
  return parseDouble(calculate(state).display)
}

/** Display text with grouping (iOS formatDisplayNumber, decimal style; keeps up to 3 fraction digits). */
export function formatCalculatorDisplay(display: string): string {
  const n = Number(display)
  if (display.trim() === '' || !Number.isFinite(n)) return display
  if (n % 1 === 0) return formatNumber(n)
  const rounded = Math.round(n * 1000) / 1000
  const [, frac = ''] = String(Math.abs(rounded)).split('.')
  const sign = n < 0 ? '-' : ''
  return `${sign}${formatNumber(Math.abs(Math.trunc(rounded)))}${frac ? `.${frac}` : ''}`
}
