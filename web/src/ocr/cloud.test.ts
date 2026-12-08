import { describe, expect, it, vi } from 'vitest'
import { customKey, makeDate, type CategoryDef, type PaymentSource } from '../domain'
import {
  CLOUD_ENDPOINT,
  CLOUD_FALLBACK,
  CloudOcrError,
  CONSENT_REQUIRED_NOTICE,
  isConsentRequiredError,
  cloudCategories,
  cloudFallbackNotice,
  itemsFromCloud,
  matchPaymentSource,
  requestCloudOcr,
  scaledSize,
  type CloudImageResult,
  type CloudRequestBody,
  type MapContext,
} from './cloud'

const cafe: CategoryDef = {
  id: 'AAAAAAAA-0000-4000-8000-000000000001',
  name: '카페',
  iconName: 'cup.and.saucer.fill',
  kind: '지출',
  colorHex: null,
  sortOrder: 0,
  deleted: false,
  clientUpdatedMs: 1,
}
const allowance: CategoryDef = { ...cafe, id: 'aaaaaaaa-0000-4000-8000-000000000002', name: '용돈', kind: '수입' }
const removed: CategoryDef = { ...cafe, id: 'aaaaaaaa-0000-4000-8000-000000000003', name: '삭제됨', deleted: true }

const source = (id: string, name: string, over: Partial<PaymentSource> = {}): PaymentSource => ({
  id,
  name,
  colorHex: '#000000',
  sortOrder: 0,
  deleted: false,
  clientUpdatedMs: 0,
  ...over,
})
const shinhan = source('11111111-0000-4000-8000-00000000000A', '신한 체크카드')
const kb = source('22222222-0000-4000-8000-000000000000', 'KB 신용카드', { sortOrder: 1 })
const cash = source('33333333-0000-4000-8000-000000000000', '현금', { sortOrder: 2 })
const gone = source('44444444-0000-4000-8000-000000000000', '토스', { deleted: true })
const sources = [shinhan, kb, cash, gone]

const ctx: MapContext = {
  customDefs: [cafe, allowance, removed],
  sources,
  defaultSourceId: 'default-id',
  selectedDate: makeDate(2026, 12, 5),
}

const tx = (over: Partial<CloudImageResult['transactions'][number]> = {}) => ({
  date: '2026-12-04',
  amount: 4500,
  type: 'expense' as const,
  merchant: '감동란',
  categoryKey: '식비',
  paymentHint: null,
  confidence: 0.9,
  ...over,
})

describe('scaledSize', () => {
  it('caps the long side at 1600 and keeps the aspect ratio', () => {
    expect(scaledSize(4032, 3024)).toEqual({ width: 1600, height: 1200 })
    expect(scaledSize(1170, 2532)).toEqual({ width: 739, height: 1600 })
  })
  it('never upscales and survives bad input', () => {
    expect(scaledSize(800, 600)).toEqual({ width: 800, height: 600 })
    expect(scaledSize(1600, 1600)).toEqual({ width: 1600, height: 1600 })
    expect(scaledSize(0, 100)).toEqual({ width: 1, height: 1 })
    expect(scaledSize(100000, 10)).toEqual({ width: 1600, height: 1 })
  })
})

describe('cloudCategories', () => {
  it('lists built-ins and live custom categories with their kind', () => {
    const list = cloudCategories(ctx.customDefs)
    expect(list).toContainEqual({ key: '식비', name: '식비', kind: '지출' })
    expect(list).toContainEqual({ key: '월급', name: '월급', kind: '수입' })
    expect(list).toContainEqual({ key: '기타', name: '기타', kind: '수입' })
    expect(list).toContainEqual({ key: customKey(cafe.id), name: '카페', kind: '지출' })
    expect(list).toContainEqual({ key: customKey(allowance.id), name: '용돈', kind: '수입' })
    expect(list.some((c) => c.name === '삭제됨')).toBe(false)
  })
})

describe('matchPaymentSource', () => {
  it('matches case / space-insensitively in either direction', () => {
    expect(matchPaymentSource('신한체크카드', sources)).toBe(shinhan.id.toLowerCase())
    expect(matchPaymentSource('kb 신용 카드', sources)).toBe(kb.id)
    expect(matchPaymentSource('현금결제', sources)).toBe(cash.id)
    expect(matchPaymentSource('신용카드', sources)).toBe(kb.id)
  })
  it('returns null for no hint, no match, deleted sources and ties', () => {
    expect(matchPaymentSource(null, sources)).toBeNull()
    expect(matchPaymentSource('  ', sources)).toBeNull()
    expect(matchPaymentSource('삼성카드', sources)).toBeNull()
    expect(matchPaymentSource('토스', sources)).toBeNull()
    // "카드" is inside two names of the same length → ambiguous.
    const twins = [source('a', '신한카드'), source('b', '국민카드')]
    expect(matchPaymentSource('카드', twins)).toBeNull()
    // Prefer the source whose whole name appears in the hint.
    expect(matchPaymentSource('국민카드 체크', twins)).toBe('b')
  })
})

describe('itemsFromCloud', () => {
  it('maps transactions to OCR items', () => {
    const items = itemsFromCloud(
      [
        { imageIndex: 1, imageKind: 'card_app', transactions: [tx({ merchant: '컴활비용', categoryKey: '교육', paymentHint: '신한 체크카드' })] },
        { imageIndex: 0, imageKind: 'receipt', transactions: [tx({ categoryKey: customKey(cafe.id), amount: 12000.4 })] },
      ],
      ctx,
    )
    expect(items.map((i) => ({ ...i, id: undefined }))).toEqual([
      { id: undefined, date: '2026-12-04', type: '지출', amount: 12000, category: customKey(cafe.id), memo: '감동란', selected: true, paymentSourceId: 'default-id' },
      { id: undefined, date: '2026-12-04', type: '지출', amount: 4500, category: '교육', memo: '컴활비용', selected: true, paymentSourceId: shinhan.id.toLowerCase() },
    ])
    expect(new Set(items.map((i) => i.id)).size).toBe(2)
  })

  it('validates categories against the type, falls back to 기타', () => {
    const items = itemsFromCloud(
      [
        {
          imageIndex: 0,
          imageKind: 'card_app',
          transactions: [
            tx({ type: 'income', categoryKey: '식비' }),
            tx({ type: 'income', categoryKey: customKey(allowance.id) }),
            tx({ categoryKey: customKey(removed.id) }),
            tx({ categoryKey: 'made-up' }),
          ],
        },
      ],
      ctx,
    )
    expect(items.map((i) => [i.type, i.category])).toEqual([
      ['수입', '기타'],
      ['수입', customKey(allowance.id)],
      ['지출', '기타'],
      ['지출', '기타'],
    ])
  })

  it('falls back to the selected date and drops non-positive amounts', () => {
    const items = itemsFromCloud(
      [{ imageIndex: 0, imageKind: 'other', transactions: [tx({ date: '12.04' }), tx({ date: '2026-02-30' }), tx({ amount: 0 }), tx({ amount: -5 })] }],
      { ...ctx, defaultSourceId: null },
    )
    expect(items.map((i) => i.date)).toEqual(['2026-12-05', '2026-12-05'])
    expect(items.every((i) => i.paymentSourceId === null)).toBe(true)
  })
})

describe('requestCloudOcr', () => {
  const body: CloudRequestBody = { images: [{ mediaType: 'image/jpeg', data: '/9j/AAAA' }], today: '2026-12-07', selectedDate: '2026-12-05', categories: [] }
  const ok = { results: [{ imageIndex: 0, imageKind: 'receipt', transactions: [tx()] }], model: 'claude-opus-5-5' }

  it('POSTs JSON with the bearer token', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(ok), { status: 200 }))
    const res = await requestCloudOcr(body, 'tok', fetchMock as unknown as typeof fetch)
    expect(res).toEqual(ok)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(CLOUD_ENDPOINT)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(JSON.parse(String(init.body))).toEqual(body)
  })

  it('throws CloudOcrError on 404 / 5xx / network / malformed bodies', async () => {
    const fails = async (impl: () => Promise<Response>) => {
      const error = await requestCloudOcr(body, 'tok', vi.fn(impl) as unknown as typeof fetch).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(CloudOcrError)
      return error as CloudOcrError
    }
    expect((await fails(async () => new Response('<html>not found</html>', { status: 404 }))).status).toBe(404)
    const server = await fails(async () => new Response(JSON.stringify({ error: '잠시 후 다시 시도해 주세요' }), { status: 503 }))
    expect(server.status).toBe(503)
    expect(server.message).toBe('잠시 후 다시 시도해 주세요')
    expect((await fails(async () => Promise.reject(new TypeError('Failed to fetch')))).status).toBeNull()
    await fails(async () => new Response(JSON.stringify({ nope: true }), { status: 200 }))
  })

  it('keeps the server message and code on a usage limit (429)', async () => {
    const limited = { error: '오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 내일 다시 쓸 수 있어요.', code: 'user_daily', limit: 20 }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(limited), { status: 429 }))
    const error = await requestCloudOcr(body, 'tok', fetchMock as unknown as typeof fetch).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CloudOcrError)
    expect((error as CloudOcrError).status).toBe(429)
    expect((error as CloudOcrError).code).toBe('user_daily')
    expect((error as CloudOcrError).message).toBe(limited.error)
  })
})

describe('cloudFallbackNotice', () => {
  it('shows the server sentence for a usage limit (429)', () => {
    expect(cloudFallbackNotice(new CloudOcrError('오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 내일 다시 쓸 수 있어요.', 429, 'user_daily'))).toBe(
      '오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 내일 다시 쓸 수 있어요. 기기 안에서 인식했어요.',
    )
    expect(cloudFallbackNotice(new CloudOcrError('지금은 AI 인식을 잠시 쉬고 있어요', 429, 'service_paused'))).toBe(
      '지금은 AI 인식을 잠시 쉬고 있어요. 기기 안에서 인식했어요.',
    )
  })

  it('keeps the generic notice for anything else', () => {
    expect(cloudFallbackNotice(new CloudOcrError('HTTP 429', 429))).toBe(CLOUD_FALLBACK)
    expect(cloudFallbackNotice(new CloudOcrError('잠시 후 다시 시도해 주세요', 503, 'usage_unavailable'))).toBe(CLOUD_FALLBACK)
    expect(cloudFallbackNotice(new CloudOcrError('network'))).toBe(CLOUD_FALLBACK)
    expect(cloudFallbackNotice(new Error('boom'))).toBe(CLOUD_FALLBACK)
  })
})

describe('cloudFallbackNotice for a missing AI consent', () => {
  it('403 consent_required → consent notice', () => {
    const error = new CloudOcrError('AI 인식 동의가 필요해요.', 403, 'consent_required')
    expect(isConsentRequiredError(error)).toBe(true)
    expect(cloudFallbackNotice(error)).toBe(CONSENT_REQUIRED_NOTICE)
    expect(CONSENT_REQUIRED_NOTICE).toBe('AI 인식 동의가 필요해요. 기기 안에서 인식했어요.')
  })
  it('other 403s keep the generic text; 429 behavior unchanged', () => {
    const other = new CloudOcrError('forbidden', 403, 'other')
    expect(isConsentRequiredError(other)).toBe(false)
    expect(cloudFallbackNotice(other)).toBe(CLOUD_FALLBACK)
    expect(cloudFallbackNotice(new CloudOcrError('오늘 쓸 수 있는 AI 인식 20장을 다 썼어요.', 429, 'user_daily'))).toBe(
      '오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 기기 안에서 인식했어요.',
    )
  })
})
