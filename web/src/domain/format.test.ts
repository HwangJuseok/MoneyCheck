import { describe, expect, it } from 'vitest'
import { formatCompact, formatNumber, won } from './format'

describe('formatCompact', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, '1K'],
    [1250, '1.3K'],
    [1249, '1.2K'],
    [1150, '1.2K'],
    [12500, '12.5K'],
    [999_949, '999.9K'],
    [999_950, '1,000K'],
    [1_000_000, '1M'],
    [1_550_000, '1.6M'],
    [1_250_000, '1.3M'],
    [12_340_000, '12.3M'],
    [1_234_000_000, '1,234M'],
    [-1250, '-1.3K'],
  ])('%d → %s', (value, expected) => {
    expect(formatCompact(value)).toBe(expected)
  })

  it('rounds sub-1000 values half-even like NumberFormatter', () => {
    expect(formatCompact(998.5)).toBe('998')
    expect(formatCompact(997.5)).toBe('998')
    expect(formatCompact(12.4)).toBe('12')
  })
})

describe('won / formatNumber', () => {
  it('groups and truncates like Int(x).formatted()', () => {
    expect(won(1234)).toBe('1,234원')
    expect(won(0)).toBe('0원')
    expect(won(1234567.89)).toBe('1,234,567원')
    expect(formatNumber(-1234.9)).toBe('-1,234')
    expect(formatNumber(999)).toBe('999')
  })
})
