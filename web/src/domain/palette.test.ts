import { describe, expect, it } from 'vitest'
import { contrastRatio, INK_ON_COLOR, PALETTE, PAPER_ON_COLOR, readableOn, relativeLuminance } from './palette'

describe('readableOn', () => {
  it('uses ink on light fills and paper on dark fills', () => {
    expect(readableOn('#FECA57')).toBe(INK_ON_COLOR) // yellow
    expect(readableOn('#81ECEC')).toBe(INK_ON_COLOR) // light cyan
    expect(readableOn('#FFFFFF')).toBe(INK_ON_COLOR)
    expect(readableOn('#1E3799')).toBe(PAPER_ON_COLOR) // navy
    expect(readableOn('#2D3436')).toBe(PAPER_ON_COLOR)
    expect(readableOn('#000000')).toBe(PAPER_ON_COLOR)
  })

  it('accepts short, lowercase, alpha and unprefixed hex', () => {
    expect(readableOn('#fff')).toBe(INK_ON_COLOR)
    expect(readableOn('#000')).toBe(PAPER_ON_COLOR)
    expect(readableOn('feca57')).toBe(INK_ON_COLOR)
    expect(readableOn('#1E3799FF')).toBe(PAPER_ON_COLOR)
  })

  it('falls back to paper for colors it cannot read', () => {
    expect(readableOn('var(--accent)')).toBe(PAPER_ON_COLOR)
    expect(readableOn('')).toBe(PAPER_ON_COLOR)
    expect(readableOn('#12')).toBe(PAPER_ON_COLOR)
  })

  it('always picks the higher-contrast option (≥3:1 on every palette color)', () => {
    for (const color of PALETTE) {
      const pick = readableOn(color)
      const other = pick === INK_ON_COLOR ? PAPER_ON_COLOR : INK_ON_COLOR
      const picked = contrastRatio(color, pick)!
      expect(picked).toBeGreaterThanOrEqual(contrastRatio(color, other)!)
      expect(picked).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('contrast helpers', () => {
  it('relative luminance of black and white', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1)
    expect(relativeLuminance('nope')).toBeNull()
  })

  it('contrast ratio is symmetric and 21:1 for black on white', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21)
    expect(contrastRatio('#2B4FA0', '#F7F2E6')).toBeCloseTo(contrastRatio('#F7F2E6', '#2B4FA0')!)
    expect(contrastRatio('#000', 'x')).toBeNull()
  })
})
