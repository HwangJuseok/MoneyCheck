import { describe, expect, it } from 'vitest'
import { digitsOnly, formatDigits, parseAmountText } from './amountText'
import { donutArcs, ringPath, sectorPath } from './donut'

describe('amountText', () => {
  it('keeps digits only and drops leading zeros', () => {
    expect(digitsOnly('1,2a3원')).toBe('123')
    expect(digitsOnly('0012')).toBe('12')
    expect(digitsOnly('000')).toBe('0')
    expect(digitsOnly('')).toBe('')
    expect(digitsOnly('１２')).toBe('') // full-width digits are not accepted
  })

  it('caps the length', () => {
    expect(digitsOnly('9'.repeat(20))).toHaveLength(15)
  })

  it('formats with commas', () => {
    expect(formatDigits('1234567')).toBe('1,234,567')
    expect(formatDigits('1,000')).toBe('1,000')
    expect(formatDigits('')).toBe('')
  })

  it('parses amount text', () => {
    expect(parseAmountText('12,500원')).toBe(12500)
    expect(parseAmountText('원')).toBeNull()
    expect(parseAmountText('0')).toBe(0)
  })
})

describe('donut', () => {
  it('splits the circle with gaps', () => {
    const arcs = donutArcs([1, 1, 2], 2)
    expect(arcs[0]).toEqual({ start: 1, end: 89 })
    expect(arcs[1]).toEqual({ start: 91, end: 179 })
    expect(arcs[2]).toEqual({ start: 181, end: 359 })
  })

  it('gives a single value the full circle and skips zeros', () => {
    expect(donutArcs([0, 5, 0])).toEqual([
      { start: 0, end: 0 },
      { start: 0, end: 360 },
      { start: 360, end: 360 },
    ])
  })

  it('keeps tiny segments visible', () => {
    const [, tiny] = donutArcs([10000, 1], 2)
    expect(tiny.end - tiny.start).toBeGreaterThan(0)
  })

  it('returns empty arcs for no data', () => {
    expect(donutArcs([0, 0])).toEqual([
      { start: 0, end: 0 },
      { start: 0, end: 0 },
    ])
  })

  it('builds paths', () => {
    expect(sectorPath(100, 100, 100, 60, { start: 0, end: 0 })).toBe('')
    expect(sectorPath(100, 100, 100, 60, { start: 0, end: 360 })).toBe(ringPath(100, 100, 100, 60))
    const half = sectorPath(100, 100, 100, 60, { start: 0, end: 90 })
    expect(half.startsWith('M 100 0 A 100 100 0 0 1 200 100 L 160 100')).toBe(true)
    expect(sectorPath(100, 100, 100, 60, { start: 0, end: 270 })).toContain('0 1 1')
  })
})
