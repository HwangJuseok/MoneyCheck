import { describe, expect, it, vi } from 'vitest'
import { costUsd, MODEL_CATALOG, priceFor, toKrw, worstCaseCostKrw } from './pricing'

describe('pricing', () => {
  it('has the three current models; Haiku 5.5 has no server-side fallback', () => {
    expect(MODEL_CATALOG['claude-opus-5-5']).toEqual({ input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, supportsServerFallback: true })
    expect(MODEL_CATALOG['claude-sonnet-5-5']).toEqual({ input: 2, output: 10, cacheRead: 0.1, cacheWrite5m: 2.5, supportsServerFallback: true })
    expect(MODEL_CATALOG['claude-haiku-5-5']).toEqual({ input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite5m: 0.125, supportsServerFallback: false })
    for (const p of Object.values(MODEL_CATALOG)) expect(p.cacheWrite5m).toBeCloseTo(p.input * 1.25, 10)
  })

  it('prices input, output, cache reads and cache writes', () => {
    // 1M of each → input + output + cacheRead + cacheWrite5m
    const million = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }
    expect(costUsd('claude-opus-5-5', million)).toBeCloseTo(4 + 20 + 0.2 + 5, 6)
    expect(costUsd('claude-haiku-5-5', million)).toBeCloseTo(0.1 + 0.5 + 0.01 + 0.125, 6)
    expect(costUsd('claude-sonnet-5-5', { input_tokens: 2500, output_tokens: 400, cache_read_input_tokens: 1500, cache_creation_input_tokens: null })).toBe(0.00915)
    expect(costUsd('claude-opus-5-5', { input_tokens: 1000 })).toBe(0.004)
    expect(costUsd('claude-opus-5-5', null)).toBe(0)
    expect(costUsd('claude-opus-5-5', { input_tokens: -5, output_tokens: Number.NaN })).toBe(0)
  })

  it('converts to KRW and computes the worst case per image', () => {
    expect(toKrw(0.02224, 1330)).toBe(29.58)
    // 8000 × $4 + 16000 × $20 per 1M = $0.352 → ₩468.16
    expect(worstCaseCostKrw('claude-opus-5-5', 16000, 1330)).toBe(468.16)
    expect(worstCaseCostKrw('claude-haiku-5-5', 16000, 1000, 10000)).toBe(9)
  })

  it('prices dated / suffixed ids like their catalog id', () => {
    expect(priceFor('claude-haiku-5-5-20261001')).toEqual(MODEL_CATALOG['claude-haiku-5-5'])
    expect(priceFor('claude-sonnet-5-5-fast')).toEqual(MODEL_CATALOG['claude-sonnet-5-5'])
  })

  it('prices unknown models as the most expensive entry and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(priceFor('claude-mystery-1')).toEqual(MODEL_CATALOG['claude-opus-5-5'])
    expect(costUsd('claude-mystery-1', { output_tokens: 1e6 })).toBe(20)
    priceFor('claude-mystery-1')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
