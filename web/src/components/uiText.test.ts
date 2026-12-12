import { describe, expect, it } from 'vitest'
import { budgetCaption, budgetOverText, budgetRemainingText, budgetUsageText, monthTitle, signedAmount } from './uiText'

describe('uiText', () => {
  it('formats the month title like iOS', () => {
    const today = new Date(2026, 11, 7)
    expect(monthTitle(new Date(2026, 8, 1), today)).toBe('9월')
    expect(monthTitle(new Date(2025, 11, 1), today)).toBe('2025년 12월')
  })

  it('formats the budget caption', () => {
    const base = { startKey: '', endKey: '' }
    expect(budgetCaption({ ...base, budget: 1_000_000, spent: 250_000, progress: 0.25, remaining: 750_000 })).toBe(
      '예산 25% 사용 · 남은 금액 750,000원',
    )
    expect(budgetCaption({ ...base, budget: 100_000, spent: 120_000, progress: 1.2, remaining: -20_000 })).toBe(
      '예산 120% 사용 · 20,000원 초과',
    )
    expect(budgetCaption({ ...base, budget: 0, spent: 0, progress: 0, remaining: 0 })).toBe('예산이 설정되지 않았어요')
  })

  it('prefixes the group name on a group tab', () => {
    const base = { startKey: '', endKey: '' }
    expect(budgetCaption({ ...base, budget: 600_000, spent: 384_000, progress: 0.64, remaining: 216_000 }, '주석')).toBe(
      '주석 예산 64% 사용 · 남은 금액 216,000원',
    )
    expect(budgetCaption({ ...base, budget: 100_000, spent: 150_000, progress: 1.5, remaining: -50_000 }, '예주')).toBe(
      '예주 예산 150% 사용 · 50,000원 초과',
    )
    expect(budgetCaption({ ...base, budget: 0, spent: 10_000, progress: 0, remaining: -10_000 }, '예주')).toBe(
      '예산이 설정되지 않았어요',
    )
  })

  it('splits the caption into the usage caption and the 남은 예산 amount', () => {
    const base = { startKey: '', endKey: '' }
    const under = { ...base, budget: 1_000_000, spent: 968_250, progress: 0.96825, remaining: 31_750 }
    const over = { ...base, budget: 100_000, spent: 120_000, progress: 1.2, remaining: -20_000 }
    expect(budgetUsageText(under)).toBe('예산 97% 사용')
    expect(budgetUsageText(under, '주석')).toBe('주석 예산 97% 사용')
    expect(budgetRemainingText(under)).toBe('31,750원')
    expect(budgetUsageText(over)).toBe('예산 120% 사용')
    expect(budgetRemainingText(over)).toBe('20,000원 초과')
    expect(budgetUsageText({ ...base, budget: 0, spent: 0, progress: 0, remaining: 0 })).toBe('예산이 설정되지 않았어요')
  })

  it('says how far over the budget it went', () => {
    const base = { startKey: '', endKey: '' }
    expect(budgetOverText({ ...base, budget: 1_000_000, spent: 1_150_000, progress: 1.15, remaining: -150_000 })).toBe(
      '예산보다 150,000원 더 썼어요',
    )
    expect(budgetOverText({ ...base, budget: 1_000_000, spent: 968_250, progress: 0.96825, remaining: 31_750 })).toBeNull()
    expect(budgetOverText({ ...base, budget: 1_000, spent: 1_000, progress: 1, remaining: 0 })).toBeNull()
    expect(budgetOverText({ ...base, budget: 0, spent: 5_000, progress: 0, remaining: -5_000 })).toBeNull()
  })

  it('signs amounts by type', () => {
    expect(signedAmount('수입', 1234)).toBe('+1,234원')
    expect(signedAmount('고정 지출', 1234)).toBe('-1,234원')
  })
})
