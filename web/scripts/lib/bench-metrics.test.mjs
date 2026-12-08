import { describe, expect, it } from 'vitest'
import { agreement, imageKindOf, merchantSimilarity, percentile, scoreAgainst, scoreList, signature, summarizeModel, toScorable } from './bench-metrics.mjs'
import { scoreImage, similarity } from './ocr-fixtures.mjs'

describe('ocr-fixtures scoring (used by ocr-eval.mjs)', () => {
  it('similarity ignores spaces and case', () => {
    expect(similarity('스타벅스 강남역점', '스타벅스강남역점')).toBe(1)
    expect(similarity('', '')).toBe(1)
    expect(similarity('abcd', 'abcx')).toBeCloseTo(0.75)
  })

  it('scoreImage matches by amount and counts extras', () => {
    const s = scoreImage(
      [
        { amount: 5600, date: '2026-12-05', merchant: '스타벅스 강남R점' },
        { amount: 3200, date: '2026-12-05', merchant: 'GS25 역삼점', type: '지출' },
      ],
      [
        { amount: 3200, date: '2026-12-04', merchant: 'GS25역삼점', type: '지출' },
        { amount: 324500, date: '2026-12-05', merchant: '12월 이용금액', type: '지출' },
      ],
    )
    expect(s).toMatchObject({ amount: 1, date: 0, merchant: 1, total: 2 })
    expect(s.extra).toHaveLength(1)
  })
})

const tx = (amount, type = 'expense', merchant = '가게', date = '2026-12-05') => toScorable({ amount, type, merchant, date, categoryKey: '기타' })

describe('bench-metrics scoring', () => {
  it('merchant may be a list of accepted spellings', () => {
    expect(merchantSimilarity(['스타벅스 강남점', 'STARBUCKS'], 'starbucks')).toBe(1)
    expect(merchantSimilarity('스타벅스', '이디야')).toBeLessThan(0.8)
    const s = scoreList([{ amount: 100, date: '2026-12-05', merchant: ['A상회', '에이상회'] }], [tx(100, 'expense', '에이 상회')])
    expect(s).toMatchObject({ amount: 1, date: 1, merchant: 1, exact: 1, extra: 0, imageExact: true })
  })

  it('a given type must match (a cancellation recorded as expense is wrong)', () => {
    const expected = [{ amount: 38044, date: '2026-12-05', merchant: '가게', type: 'income' }]
    expect(scoreList(expected, [tx(38044, 'expense')])).toMatchObject({ amount: 0, date: 0, merchant: 0, exact: 0, extra: 0, imageExact: false })
    expect(scoreList(expected, [tx(38044, 'income')])).toMatchObject({ amount: 1, exact: 1, imageExact: true })
    // Fixture labels in Korean are accepted too; prefers the result of the right type.
    expect(scoreList([{ amount: 5, date: '2026-12-05', merchant: '가게', type: '수입' }], [tx(5, 'expense'), tx(5, 'income')])).toMatchObject({ amount: 1, extra: 1 })
  })

  it('expectedAny picks the best accepted answer; [] matches only an empty result', () => {
    const alts = [[{ amount: 38044, date: '2026-12-05', merchant: ['가게'], type: 'income' }], []]
    expect(scoreAgainst(alts, [])).toMatchObject({ total: 0, imageExact: true })
    expect(scoreAgainst(alts, [tx(38044, 'income')])).toMatchObject({ total: 1, exact: 1, imageExact: true })
    expect(scoreAgainst(alts, [tx(38044, 'expense')])).toMatchObject({ total: 1, amount: 0, imageExact: false })
    expect(scoreAgainst(alts, [tx(999)])).toMatchObject({ imageExact: false, extra: 1 })
    expect(scoreAgainst([[]], [tx(1)])).toMatchObject({ total: 0, extra: 1, imageExact: false })
  })

  it('percentile / signature / kind', () => {
    expect(percentile([5, 1, 3], 50)).toBe(3)
    expect(percentile([1, 2, 3, 4], 50)).toBe(2)
    expect(percentile([], 50)).toBeNull()
    expect(signature([tx(1, 'income', 'A b', 'd'), tx(0, 'expense', 'z', 'd')])).toBe('0|d|z|expense;1|d|ab|income')
    expect(imageKindOf([{}])).toBe('receipt')
    expect(imageKindOf([{}, {}])).toBe('card_app')
    expect(imageKindOf([{}], 'price_tag')).toBe('price_tag')
  })

  it('agreement needs two successful runs per image', () => {
    expect(
      agreement([
        { imageId: 'a', ok: true, signature: 'x' },
        { imageId: 'a', ok: true, signature: 'x' },
        { imageId: 'b', ok: true, signature: 'x' },
        { imageId: 'b', ok: true, signature: 'y' },
        { imageId: 'c', ok: true, signature: 'x' },
        { imageId: 'c', ok: false, signature: null },
      ]),
    ).toEqual({ agreed: 1, compared: 2 })
  })

  it('summarizes a model end to end, split by kind', () => {
    const usage = { input: 3000, output: 600, cacheRead: 0, cacheWrite: 0 }
    const call = (over) => ({
      imageId: 'r',
      imageKind: 'receipt',
      ok: true,
      expectedCount: 1,
      score: { total: 1, amount: 1, date: 1, merchant: 1, exact: 1, extra: 0, imageExact: true },
      resultCount: 1,
      usage,
      costKrw: 20,
      latencyMs: 1000,
      responseModel: 'claude-opus-5-5',
      signature: 's',
      ...over,
    })
    const s = summarizeModel([
      call({}),
      call({ costKrw: 30, latencyMs: 3000, usage: { ...usage, output: 900 } }),
      call({
        imageId: 'l',
        imageKind: 'card_app',
        expectedCount: 4,
        score: { total: 4, amount: 3, date: 2, merchant: 3, exact: 2, extra: 1, imageExact: false },
        resultCount: 4,
        costKrw: 50,
      }),
      call({ ok: false, score: null, usage: null, resultCount: 0, error: { name: 'APIConnectionTimeoutError', status: null, code: 'timeout' }, latencyMs: 27000 }),
    ])
    expect(s).toMatchObject({ calls: 4, success: 3, successRate: 0.75, expected: 7, extra: 1, maxOutputTokens: 900, imageExact: 2, images: 4 })
    expect(s.amountAcc).toBeCloseTo(5 / 7)
    expect(s.dateAcc).toBeCloseTo(4 / 7)
    expect(s.exactAcc).toBeCloseTo(4 / 7)
    expect(s.costKrw.byKind.receipt).toEqual({ mean: 25, max: 30, n: 2 })
    expect(s.costKrw.byKind.card_app).toEqual({ mean: 50, max: 50, n: 1 })
    expect(s.accuracyByKind.receipt).toMatchObject({ images: 3, expected: 3, amountAcc: 2 / 3, imageExact: 2 })
    expect(s.accuracyByKind.card_app).toMatchObject({ images: 1, amountAcc: 0.75 })
    expect(s.latencyMs).toEqual({ p50: 1000, max: 27000 })
    expect(s.receiptRule).toEqual({ receipts: 2, oneTransaction: 2, totalMatch: 2 })
    expect(s.agreement).toEqual({ agreed: 1, compared: 1 })
    expect(s.errors).toEqual({ 'APIConnectionTimeoutError timeout': 1 })
    expect(s.responseModels).toEqual(['claude-opus-5-5'])
  })
})
