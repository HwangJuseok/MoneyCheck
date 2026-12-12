import { describe, expect, it } from 'vitest'
import { dailySpendBasis, spendDotSize, SPEND_DOT_MAX, SPEND_DOT_MIN } from './spendDot'

const DAILY = 1_000_000 / 31

describe('spendDotSize', () => {
  it('follows d = 6 + 9·√(expense ÷ daily budget) (comp D examples)', () => {
    const d = (expense: number) => Math.round(spendDotSize(expense, DAILY)!.diameter)
    expect(d(1_500)).toBe(8)
    expect(d(8_900)).toBe(11)
    expect(d(15_000)).toBe(12)
    expect(d(39_000)).toBe(16)
    expect(d(93_500)).toBe(21)
    expect(d(120_000)).toBe(23)
    expect(spendDotSize(DAILY, DAILY)!.diameter).toBeCloseTo(15)
  })

  it('stops at 24px and marks the capped day', () => {
    expect(spendDotSize(673_400, DAILY)).toEqual({ diameter: SPEND_DOT_MAX, capped: true })
    expect(spendDotSize(120_000, DAILY)!.capped).toBe(false)
    // Exactly 4× the daily budget reaches the cap without passing it.
    expect(spendDotSize(4 * DAILY, DAILY)).toEqual({ diameter: SPEND_DOT_MAX, capped: false })
    expect(spendDotSize(4.1 * DAILY, DAILY)!.capped).toBe(true)
  })

  it('draws nothing without an expense or a daily basis', () => {
    expect(spendDotSize(0, DAILY)).toBeNull()
    expect(spendDotSize(-5, DAILY)).toBeNull()
    expect(spendDotSize(1_000, 0)).toBeNull()
    expect(spendDotSize(1_000, Number.NaN)).toBeNull()
    expect(spendDotSize(1, DAILY)!.diameter).toBeGreaterThan(SPEND_DOT_MIN)
  })
})

describe('dailySpendBasis', () => {
  it('is the monthly budget ÷ days in the month', () => {
    expect(dailySpendBasis(1_000_000, 31, [5_000])).toBeCloseTo(DAILY)
    expect(dailySpendBasis(600_000, 30, [])).toBe(20_000)
  })

  it('falls back to the median of the spending days without a budget', () => {
    expect(dailySpendBasis(0, 31, [0, 10_000, 0, 30_000, 20_000])).toBe(20_000)
    expect(dailySpendBasis(0, 31, [10_000, 40_000])).toBe(25_000)
    expect(dailySpendBasis(-1, 31, [7_000])).toBe(7_000)
    expect(dailySpendBasis(0, 31, [0, 0])).toBe(0)
    expect(dailySpendBasis(0, 31, [])).toBe(0)
  })
})
