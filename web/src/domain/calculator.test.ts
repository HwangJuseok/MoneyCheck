import { describe, expect, it } from 'vitest'
import type { CalculatorAction, CalculatorState } from './calculator'
import { calculatorReducer, calculatorResult, formatCalculatorDisplay, initCalculator } from './calculator'

function press(keys: string, start: CalculatorState = initCalculator()): CalculatorState {
  let state = start
  const tokens = keys.match(/00|[0-9]|[+\-*/=CB]/g) ?? []
  for (const token of tokens) {
    let action: CalculatorAction
    if (token === '=') action = { type: 'equals' }
    else if (token === 'C') action = { type: 'clear' }
    else if (token === 'B') action = { type: 'backspace' }
    else if ('+-*/'.includes(token)) action = { type: 'operator', op: token as '+' | '-' | '*' | '/' }
    else action = { type: 'digit', value: token as '00' }
    state = calculatorReducer(state, action)
  }
  return state
}

describe('calculator', () => {
  it('12+3= → 15', () => {
    expect(press('12+3=')).toEqual({ expression: '', display: '15' })
  })

  it('10/4= → 2.5 and other one-decimal results', () => {
    expect(press('10/4=').display).toBe('2.5')
    expect(press('10/3=').display).toBe('3.3')
    expect(press('2/3=').display).toBe('0.7')
    expect(press('5/0=').display).toBe('0')
  })

  it('7 then backspace → 0', () => {
    expect(press('7B').display).toBe('0')
    expect(press('123B').display).toBe('12')
  })

  it('operators chain (each operator calculates the pending one first)', () => {
    const s = press('2+3*')
    expect(s).toEqual({ expression: '5 * ', display: '0' })
    expect(press('4=', s).display).toBe('20')
    expect(press('9-12=').display).toBe('-3')
  })

  it('00 and leading zero handling', () => {
    expect(press('00').display).toBe('0')
    expect(press('500').display).toBe('500')
    expect(press('1000').display).toBe('1000')
    expect(press('0').display).toBe('0')
  })

  it('clear and initial amount', () => {
    expect(press('12+3C')).toEqual({ expression: '', display: '0' })
    expect(initCalculator(15000.7)).toEqual({ expression: '', display: '15000' })
    expect(initCalculator(0).display).toBe('0')
  })

  it('result for 입력 완료 applies the pending expression', () => {
    expect(calculatorResult(press('1200+300'))).toBe(1500)
    expect(calculatorResult(press('10/4'))).toBe(2.5)
    expect(calculatorResult(press('42'))).toBe(42)
  })

  it('display formatting', () => {
    expect(formatCalculatorDisplay('1234567')).toBe('1,234,567')
    expect(formatCalculatorDisplay('2.5')).toBe('2.5')
    expect(formatCalculatorDisplay('-3')).toBe('-3')
  })
})
