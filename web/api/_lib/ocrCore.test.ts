import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG, type AiConfig } from './aiConfig'
import {
  FINALIZE_TIMEOUT_MS,
  base64DecodedBytes,
  bearerToken,
  createOcrHandler,
  createRateLimiter,
  extractWithClaude,
  limitMessage,
  mapError,
  MAX_IMAGE_BYTES,
  OcrError,
  parseEffort,
  readImageSize,
  sanitizeExtraction,
  usageRow,
  validateOcrRequest,
  type ClaudeOptions,
  type HandlerDeps,
  type OcrRequest,
} from './ocrCore'
import { worstCaseCostKrw } from './pricing'
import type { FinalizeRow, ReserveArgs, ReserveResult, UsageStore } from './usageStore'

// Minimal image headers with real pixel sizes (only the header is read by the validator).
const bytesOf = (...parts: (number[] | string)[]) =>
  Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))))
const be16 = (v: number) => [(v >> 8) & 0xff, v & 0xff]
const be32 = (v: number) => [(v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]
const le16 = (v: number) => [v & 0xff, (v >> 8) & 0xff]
const le24 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff]
const le32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]

/** SOI, APP0 (JFIF), DQT-like filler segment, then SOFn. */
const jpegBytes = (w: number, h: number, sof = 0xc0) =>
  bytesOf([0xff, 0xd8, 0xff, 0xe0, ...be16(16)], 'JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0], [0xff, 0xdb, ...be16(4), 0, 0], [0xff, sof, ...be16(17), 8, ...be16(h), ...be16(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1], [0xff, 0xd9])
const pngBytes = (w: number, h: number) =>
  bytesOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13)], 'IHDR', [...be32(w), ...be32(h), 8, 2, 0, 0, 0, 0, 0, 0, 0])
const webpVp8x = (w: number, h: number) => bytesOf('RIFF', le32(22), 'WEBPVP8X', le32(10), [0, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)])
const webpVp8 = (w: number, h: number) => bytesOf('RIFF', le32(22), 'WEBPVP8 ', le32(10), [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(w), ...le16(h)])
const webpVp8l = (w: number, h: number) => {
  const bits = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14)
  return bytesOf('RIFF', le32(22), 'WEBPVP8L', le32(10), [0x2f, ...le32(bits >>> 0), 0, 0, 0, 0, 0])
}
const b64 = (b: Buffer) => b.toString('base64')

const JPEG = b64(jpegBytes(1200, 1600))
const categories = [
  { key: '식비', name: '식비', kind: '지출' as const },
  { key: '기타', name: '기타', kind: '지출' as const },
  { key: '월급', name: '월급', kind: '수입' as const },
  { key: 'custom:abc', name: '카페', kind: '지출' as const },
]
const validBody = {
  images: [{ mediaType: 'image/jpeg', data: JPEG }],
  today: '2026-12-07',
  selectedDate: '2026-12-05',
  categories,
}
const request: OcrRequest = validBody as OcrRequest
const options: ClaudeOptions = { model: 'claude-opus-5-5', effort: 'medium', fallbacks: true, maxTokens: 16000 }
const usage = { input_tokens: 3000, output_tokens: 500, cache_read_input_tokens: 1200, cache_creation_input_tokens: 0 }

function message(overrides: Record<string, unknown> = {}, text = '{"transactions":[],"imageKind":"other"}') {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'text', text, citations: null }],
    stop_reason: 'end_turn',
    stop_details: null,
    stop_sequence: null,
    usage: {},
    ...overrides,
  } as unknown as Anthropic.Beta.BetaMessage
}

function fakeClient(create: (params: Record<string, unknown>) => Promise<Anthropic.Beta.BetaMessage>) {
  const fn = vi.fn(create)
  return { client: { beta: { messages: { create: fn } } } as unknown as Anthropic, create: fn }
}

const apiError = (status: number, type: string, errorCode?: string) =>
  Anthropic.APIError.generate(
    status,
    { type: 'error', error: { type, message: 'x', ...(errorCode ? { details: { error_code: errorCode } } : {}) } },
    'x',
    new Headers(),
  )

describe('validateOcrRequest', () => {
  it('accepts a valid body', () => {
    const v = validateOcrRequest(validBody)
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.value.images[0].mediaType).toBe('image/jpeg')
  })

  it('rejects missing / too many images', () => {
    expect(validateOcrRequest({ ...validBody, images: [] })).toMatchObject({ ok: false, status: 400 })
    const six = Array.from({ length: 6 }, () => ({ mediaType: 'image/jpeg', data: JPEG }))
    expect(validateOcrRequest({ ...validBody, images: six })).toMatchObject({ ok: false, message: expect.stringContaining('5장') })
  })

  it('rejects bad media types, bad base64 and mismatched magic bytes', () => {
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/gif', data: JPEG }] }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/jpeg', data: '/9j/AA*A' }] }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/jpeg', data: '/9j/AAA' }] }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/png', data: JPEG }] }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/png', data: b64(pngBytes(800, 600)) }] }).ok).toBe(true)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/webp', data: b64(webpVp8(800, 600)) }] }).ok).toBe(true)
  })

  it('reads pixel sizes from JPEG, PNG and WebP headers', () => {
    expect(readImageSize(jpegBytes(1200, 1600), 'image/jpeg')).toEqual({ width: 1200, height: 1600 })
    expect(readImageSize(jpegBytes(640, 480, 0xc2), 'image/jpeg')).toEqual({ width: 640, height: 480 })
    expect(readImageSize(jpegBytes(640, 480, 0xc1), 'image/jpeg')).toEqual({ width: 640, height: 480 })
    expect(readImageSize(pngBytes(390, 844), 'image/png')).toEqual({ width: 390, height: 844 })
    expect(readImageSize(webpVp8x(1600, 900), 'image/webp')).toEqual({ width: 1600, height: 900 })
    expect(readImageSize(webpVp8(1170, 2532), 'image/webp')).toEqual({ width: 1170, height: 2532 })
    expect(readImageSize(webpVp8l(300, 200), 'image/webp')).toEqual({ width: 300, height: 200 })
    // Truncated / zero-sized / garbage headers are unreadable.
    expect(readImageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBeNull()
    expect(readImageSize(pngBytes(0, 10), 'image/png')).toBeNull()
    expect(readImageSize(Buffer.from('RIFF0000WEBPXXXX0000000000000000', 'latin1'), 'image/webp')).toBeNull()
  })

  it('rejects images whose size is unreadable or whose long side is over 2000 px', () => {
    const unreadable = validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/jpeg', data: '/9j/AAAA' }] })
    expect(unreadable).toMatchObject({ ok: false, status: 400, message: '사진 크기를 확인할 수 없어요.' })
    for (const data of [b64(jpegBytes(1500, 2001)), b64(pngBytes(2400, 100))]) {
      const mediaType = data.startsWith('/9j/') ? 'image/jpeg' : 'image/png'
      expect(validateOcrRequest({ ...validBody, images: [{ mediaType, data }] })).toMatchObject({
        ok: false,
        status: 400,
        message: expect.stringContaining('사진이 너무 커요'),
      })
    }
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/jpeg', data: b64(jpegBytes(2000, 1500)) }] }).ok).toBe(true)
  })

  it('caps the serialized categories at 12,000 characters', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ key: `custom:${'k'.repeat(40)}${i}`, name: '가'.repeat(30), kind: '지출' }))
    expect(JSON.stringify(many).length).toBeGreaterThan(12_000)
    expect(validateOcrRequest({ ...validBody, categories: many })).toMatchObject({ ok: false, status: 400, message: '카테고리 목록이 너무 길어요.' })
    expect(validateOcrRequest({ ...validBody, categories: many.slice(0, 50) }).ok).toBe(true)
  })

  it('rejects images over 4.5MB decoded', () => {
    const len = Math.ceil(((MAX_IMAGE_BYTES + 3) * 4) / 3 / 4) * 4
    const big = '/9j/' + 'A'.repeat(len - 4)
    expect(base64DecodedBytes(big)).toBeGreaterThan(MAX_IMAGE_BYTES)
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/jpeg', data: big }] })).toMatchObject({
      ok: false,
      message: expect.stringContaining('너무 커요'),
    })
  })

  it('rejects bad dates and categories', () => {
    expect(validateOcrRequest({ ...validBody, today: '2026-02-30' }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, selectedDate: '12/05' }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, categories: [{ key: 'x', name: 'x', kind: '고정 지출' }] }).ok).toBe(false)
    expect(validateOcrRequest({ ...validBody, categories: 'x' }).ok).toBe(false)
    expect(validateOcrRequest(null).ok).toBe(false)
  })

  it('base64DecodedBytes accounts for padding', () => {
    expect(base64DecodedBytes('QUJD')).toBe(3)
    expect(base64DecodedBytes('QUI=')).toBe(2)
    expect(base64DecodedBytes('QQ==')).toBe(1)
  })
})

describe('rate limiter / helpers', () => {
  it('allows 20 per window per user', () => {
    let t = 0
    const rl = createRateLimiter(20, 1000, () => t)
    for (let i = 0; i < 20; i++) expect(rl.hit('u')).toBe(true)
    expect(rl.hit('u')).toBe(false)
    expect(rl.hit('other')).toBe(true)
    t = 1000
    expect(rl.hit('u')).toBe(true)
  })

  it('parses bearer tokens and effort', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def')
    expect(bearerToken('bearer x')).toBe('x')
    expect(bearerToken('Basic x')).toBeNull()
    expect(bearerToken(null)).toBeNull()
    expect(parseEffort('HIGH')).toBe('high')
    expect(parseEffort('fast')).toBe('medium')
    expect(parseEffort(undefined)).toBe('medium')
  })
})

describe('sanitizeExtraction', () => {
  it('fixes dates, categories, amounts and confidence', () => {
    const out = sanitizeExtraction(
      {
        imageKind: 'budget_app',
        transactions: [
          { date: '2026-12-04', amount: 3500.4, type: 'expense', merchant: ' 감동란 ', categoryKey: '식비', paymentHint: ' 체크카드 ', confidence: 1.4 },
          { date: '12.04', amount: 120000, type: 'expense', merchant: '컴활비용', categoryKey: '월급', paymentHint: '', confidence: 0.9 },
          { date: '2026-12-01', amount: 0, type: 'expense', merchant: '0원', categoryKey: '식비', paymentHint: null, confidence: 1 },
          { date: '2026-12-02', amount: 2500000, type: 'income', merchant: '급여', categoryKey: '월급', paymentHint: null, confidence: 0.8 },
        ],
      },
      request,
    )
    expect(out).toEqual([
      { date: '2026-12-04', amount: 3500, type: 'expense', merchant: '감동란', categoryKey: '식비', paymentHint: '체크카드', confidence: 1 },
      { date: '2026-12-05', amount: 120000, type: 'expense', merchant: '컴활비용', categoryKey: '기타', paymentHint: null, confidence: 0.9 },
      { date: '2026-12-02', amount: 2500000, type: 'income', merchant: '급여', categoryKey: '월급', paymentHint: null, confidence: 0.8 },
    ])
  })
})

describe('extractWithClaude', () => {
  it('sends image + structured output + fallback beta, then parses the JSON', async () => {
    const text = JSON.stringify({
      imageKind: 'receipt',
      transactions: [{ date: '2026-12-04', amount: 12000, type: 'expense', merchant: '스타벅스', categoryKey: 'custom:abc', paymentHint: null, confidence: 0.95 }],
    })
    const { client, create } = fakeClient(async () => message({}, text))
    const out = await extractWithClaude(client, request.images[0], request, options)
    expect(out.extraction.transactions[0].merchant).toBe('스타벅스')
    const params = create.mock.calls[0][0] as Record<string, unknown>
    expect(params.model).toBe('claude-opus-5-5')
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01'])
    expect(params.fallbacks).toBe('default')
    expect(params).not.toHaveProperty('thinking')
    expect(params).not.toHaveProperty('temperature')
    expect(params).not.toHaveProperty('tool_choice')
    const outputConfig = params.output_config as { effort: string; format: { type: string } }
    expect(outputConfig.effort).toBe('medium')
    expect(outputConfig.format.type).toBe('json_schema')
    const messages = params.messages as { role: string; content: { type: string; source?: { media_type: string } }[] }[]
    expect(messages.at(-1)?.role).toBe('user')
    expect(messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg' } })
  })

  it('retries once without fallbacks on a 400', async () => {
    let calls = 0
    const { client, create } = fakeClient(async () => {
      calls++
      if (calls === 1) throw apiError(400, 'invalid_request_error')
      return message()
    })
    await extractWithClaude(client, request.images[0], request, options)
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[1][0]).not.toHaveProperty('fallbacks')
    expect(create.mock.calls[1][0]).not.toHaveProperty('betas')
  })

  it('checks stop_reason before reading content; failures keep usage and model for billing', async () => {
    const billed = { usage, model: 'claude-opus-5-5' }
    const refusal = fakeClient(async () => message({ ...billed, stop_reason: 'refusal', content: [] }))
    await expect(extractWithClaude(refusal.client, request.images[0], request, options)).rejects.toMatchObject({
      status: 422,
      code: 'refusal',
      usage,
      model: 'claude-opus-5-5',
    })
    const truncated = fakeClient(async () => message({ ...billed, stop_reason: 'max_tokens' }, '{"transactions":[{"da'))
    await expect(extractWithClaude(truncated.client, request.images[0], request, options)).rejects.toMatchObject({ status: 502, code: 'max_tokens', usage })
    const garbage = fakeClient(async () => message(billed, '{"foo":1}'))
    await expect(extractWithClaude(garbage.client, request.images[0], request, options)).rejects.toMatchObject({ status: 502, code: 'parse', usage })
  })

  it('returns usage, actual model and stop reason; uses maxTokens from the options', async () => {
    const { client, create } = fakeClient(async () => message({ usage, model: 'claude-opus-5-5-fallback' }))
    const out = await extractWithClaude(client, request.images[0], request, { ...options, maxTokens: 9000 })
    expect(out).toMatchObject({ model: 'claude-opus-5-5-fallback', usage, stopReason: 'end_turn' })
    expect((create.mock.calls[0][0] as { max_tokens: number }).max_tokens).toBe(9000)
  })

  it('sends the fallback only for models that support it (not Haiku 5.5, not when turned off)', async () => {
    for (const opts of [
      { ...options, model: 'claude-haiku-5-5' },
      { ...options, model: 'claude-unknown-9' },
      { ...options, fallbacks: false },
    ]) {
      const { client, create } = fakeClient(async () => message())
      await extractWithClaude(client, request.images[0], request, opts)
      expect(create).toHaveBeenCalledTimes(1)
      expect(create.mock.calls[0][0]).not.toHaveProperty('fallbacks')
      expect(create.mock.calls[0][0]).not.toHaveProperty('betas')
    }
    const sonnet = fakeClient(async () => message())
    await extractWithClaude(sonnet.client, request.images[0], request, { ...options, model: 'claude-sonnet-5-5' })
    expect(sonnet.create.mock.calls[0][0]).toMatchObject({ fallbacks: 'default' })
  })
})

describe('mapError', () => {
  it('maps SDK errors to Korean messages without leaking details', () => {
    expect(mapError(apiError(429, 'rate_limit_error'))).toEqual({ status: 429, message: '잠시 후 다시 시도해 주세요' })
    expect(mapError(apiError(429, 'rate_limit_error', 'enforced_spend_limit_reached')).status).toBe(429)
    expect(mapError(apiError(401, 'authentication_error'))).toEqual({ status: 500, message: '서버 설정 오류(ANTHROPIC_API_KEY)' })
    expect(mapError(apiError(403, 'permission_error')).message).toContain('ANTHROPIC_API_KEY')
    expect(mapError(apiError(529, 'overloaded_error')).status).toBe(503)
    expect(mapError(new Anthropic.APIConnectionError({ message: 'net' })).status).toBe(503)
    expect(mapError(new Error('boom')).status).toBe(500)
    // The clients append their own "on-device" sentence.
    expect(mapError(apiError(429, 'rate_limit_error', 'enforced_spend_limit_reached')).message).not.toContain('기기 안에서')
  })
})

describe('limitMessage / usageRow', () => {
  it('has a Korean message per limit code', () => {
    expect(limitMessage('user_daily', 20)).toBe('오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 내일 다시 쓸 수 있어요.')
    expect(limitMessage('user_monthly', 150)).toBe('이번 달 AI 인식 150장을 다 썼어요. 다음 달에 다시 쓸 수 있어요.')
    expect(limitMessage('household_daily', 40)).toBe('가족이 함께 쓰는 오늘 AI 인식 40장을 다 썼어요.')
    expect(limitMessage('household_monthly', 300)).toBe('가족이 함께 쓰는 이번 달 AI 인식 300장을 다 썼어요.')
    expect(limitMessage('user_daily_attempts', 60)).toBe('오늘 AI 인식 시도가 너무 많았어요. 내일 다시 시도해 주세요.')
    expect(limitMessage('service_paused', null)).toBe('지금은 AI 인식을 잠시 쉬고 있어요.')
    for (const code of ['user_daily', 'user_monthly', 'household_daily', 'household_monthly', 'user_daily_attempts', 'service_paused', 'x']) {
      expect(limitMessage(code, 1)).not.toContain('기기 안에서')
    }
  })

  const ctx = { requestedModel: 'claude-opus-5-5', krwPerUsd: 1330, reservedCostKrw: 468.16 }

  it('bills timeouts / connection errors at the reserved cost and API status errors at 0', () => {
    const timeout = usageRow('id1', { status: 'rejected', reason: new Anthropic.APIConnectionTimeoutError() }, 27000, ctx)
    expect(timeout).toMatchObject({ status: 'failed', billable: true, cost_krw: 468.16, error_code: 'timeout', latency_ms: 27000, input_tokens: 0 })
    expect(timeout.cost_usd).toBeCloseTo(468.16 / 1330, 5)
    expect(usageRow('id', { status: 'rejected', reason: new Anthropic.APIConnectionError({ message: 'x' }) }, 1, ctx)).toMatchObject({
      billable: true,
      error_code: 'connection',
    })
    expect(usageRow('id', { status: 'rejected', reason: apiError(400, 'invalid_request_error') }, 1, ctx)).toMatchObject({
      billable: false,
      cost_krw: 0,
      cost_usd: 0,
      error_code: 'api_4xx',
      model: 'claude-opus-5-5',
    })
    expect(usageRow('id', { status: 'rejected', reason: apiError(500, 'api_error') }, 1, ctx).error_code).toBe('api_5xx')
    expect(usageRow('id', { status: 'rejected', reason: apiError(529, 'overloaded_error') }, 1, ctx)).toMatchObject({ error_code: 'overloaded', billable: false })
  })

  it('bills failures after generation at the real cost', () => {
    const refusal = new OcrError(422, 'x', { code: 'refusal', usage: { input_tokens: 1000, output_tokens: 100 }, model: 'claude-opus-5' })
    const row = usageRow('id', { status: 'rejected', reason: refusal }, 5, ctx)
    expect(row).toMatchObject({ status: 'failed', billable: true, error_code: 'refusal', model: 'claude-opus-5', input_tokens: 1000, output_tokens: 100 })
    expect(row.cost_krw).toBeGreaterThan(0)
  })
})

function fakeStore(over: Partial<{ reserve: (a: ReserveArgs) => Promise<ReserveResult>; finalize: (rows: FinalizeRow[]) => Promise<void> }> = {}) {
  const reserve = vi.fn(over.reserve ?? (async (a: ReserveArgs): Promise<ReserveResult> => ({ ok: true, ids: Array.from({ length: a.images }, (_, i) => `row-${i}`), householdId: 'h1', usageDay: '2026-12-08' })))
  const finalize = vi.fn(over.finalize ?? (async () => {}))
  const store: UsageStore = { reserve, finalize }
  return { store, reserve, finalize }
}

describe('createOcrHandler', () => {
  const okText = JSON.stringify({
    imageKind: 'card_app',
    transactions: [{ date: '2026-12-04', amount: 4500, type: 'expense', merchant: '감동란', categoryKey: '식비', paymentHint: '체크카드', confidence: 0.9 }],
  })

  function setup(over: Partial<HandlerDeps> = {}, config: Partial<AiConfig> = {}) {
    const { client, create } = fakeClient(async () => message({ usage }, okText))
    const usageStore = fakeStore()
    let t = 1000
    const deps: HandlerDeps = {
      verifyUser: async (token) => (token === 'good' ? 'user-1' : null),
      getClient: () => client,
      getUsageStore: () => usageStore.store,
      rateLimiter: createRateLimiter(),
      // Pinned to Opus so cost expectations do not change with the default model.
      config: { ...DEFAULT_AI_CONFIG, model: 'claude-opus-5-5', ...config },
      now: () => (t += 250),
      newRequestId: () => '00000000-0000-4000-8000-000000000001',
      ...over,
    }
    return { handler: createOcrHandler(deps), create, ...usageStore }
  }

  const post = (body: unknown, token: string | null = 'good') =>
    new Request('https://x.test/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

  it('returns results for a valid request and records the usage', async () => {
    const { handler, create, reserve, finalize } = setup()
    const res = await handler(post(validBody))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      model: 'claude-opus-5-5',
      results: [
        {
          imageIndex: 0,
          imageKind: 'card_app',
          transactions: [{ date: '2026-12-04', amount: 4500, type: 'expense', merchant: '감동란', categoryKey: '식비', paymentHint: '체크카드', confidence: 0.9 }],
        },
      ],
    })
    expect(create).toHaveBeenCalledTimes(1)
    expect(reserve).toHaveBeenCalledWith({
      userId: 'user-1',
      feature: 'receipt_ocr',
      images: 1,
      requestedModel: 'claude-opus-5-5',
      reservedCostKrw: worstCaseCostKrw('claude-opus-5-5', 16000, 1330),
      limits: { ...DEFAULT_AI_CONFIG.limits, requireConsent: true, consentMinVersion: 1, requireAgeCheck: true },
      requestId: '00000000-0000-4000-8000-000000000001',
    })
    expect(finalize).toHaveBeenCalledTimes(1)
    const rows = finalize.mock.calls[0][0]
    // 3000 × $4 + 500 × $20 + 1200 × $0.20 per 1M = $0.02224 → ₩29.58
    expect(rows).toEqual([
      {
        id: 'row-0',
        status: 'success',
        billable: true,
        model: 'claude-opus-5-5',
        input_tokens: 3000,
        output_tokens: 500,
        cache_read_tokens: 1200,
        cache_creation_tokens: 0,
        cost_usd: 0.02224,
        cost_krw: 29.58,
        krw_per_usd: 1330,
        latency_ms: 250,
        error_code: null,
      },
    ])
  })

  it('records the model that actually answered', async () => {
    const { client } = fakeClient(async () => message({ usage, model: 'claude-sonnet-5-5' }, okText))
    const { handler, finalize } = setup({ getClient: () => client })
    const res = await handler(post(validBody))
    expect(((await res.json()) as { model: string }).model).toBe('claude-sonnet-5-5')
    expect(finalize.mock.calls[0][0][0]).toMatchObject({ model: 'claude-sonnet-5-5', cost_usd: 0.01112 })
  })

  it('rejects non-POST, missing / bad tokens, bad bodies before reserving', async () => {
    const { handler, create, reserve } = setup()
    expect((await handler(new Request('https://x.test/api/ocr'))).status).toBe(405)
    expect((await handler(post(validBody, null))).status).toBe(401)
    expect((await handler(post(validBody, 'bad'))).status).toBe(401)
    expect((await handler(post('not json'))).status).toBe(400)
    const res = await handler(post({ ...validBody, images: [] }))
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toBe('사진이 없어요.')
    expect(create).not.toHaveBeenCalled()
    expect(reserve).not.toHaveBeenCalled()
  })

  it('500 when the API key is missing, 429 over the burst limit, mapped SDK errors', async () => {
    expect((await setup({ getClient: () => null }).handler(post(validBody))).status).toBe(500)

    const limited = setup({ rateLimiter: createRateLimiter(1) })
    expect((await limited.handler(post(validBody))).status).toBe(200)
    expect((await limited.handler(post(validBody))).status).toBe(429)
    expect(limited.reserve).toHaveBeenCalledTimes(1)

    const failing = fakeClient(async () => {
      throw apiError(401, 'authentication_error')
    })
    const res = await setup({ getClient: () => failing.client }).handler(post(validBody))
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).toContain('ANTHROPIC_API_KEY')
    expect(text).not.toContain('sk-')
  })

  it('429 with code and limit when the usage limit is reached; Claude is not called', async () => {
    const usageStore = fakeStore({ reserve: async () => ({ ok: false, code: 'user_daily', limit: 20, used: 20 }) })
    const { handler, create } = setup({ getUsageStore: () => usageStore.store })
    const res = await handler(post(validBody))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: '오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. 내일 다시 쓸 수 있어요.', code: 'user_daily', limit: 20 })
    expect(create).not.toHaveBeenCalled()
    expect(usageStore.finalize).not.toHaveBeenCalled()
  })

  it('403 consent_required when the user has not agreed to AI reading; Claude is not called', async () => {
    const usageStore = fakeStore({ reserve: async () => ({ ok: false, code: 'consent_required', limit: null, used: null }) })
    const { handler, create } = setup({ getUsageStore: () => usageStore.store })
    const res = await handler(post(validBody))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'AI 인식 동의가 필요해요.', code: 'consent_required' })
    expect(create).not.toHaveBeenCalled()
    expect(usageStore.finalize).not.toHaveBeenCalled()
  })

  it('passes the consent settings inside the limits (off → requireConsent false)', async () => {
    const { handler, reserve } = setup({}, { consentRequired: false, consentMinVersion: 3 })
    expect((await handler(post(validBody))).status).toBe(200)
    expect(reserve.mock.calls[0][0].limits).toEqual({ ...DEFAULT_AI_CONFIG.limits, requireConsent: false, consentMinVersion: 3, requireAgeCheck: true })
  })

  it('passes the age check setting inside the limits (off → requireAgeCheck false)', async () => {
    const { handler, reserve } = setup({}, { ageCheckRequired: false })
    expect((await handler(post(validBody))).status).toBe(200)
    expect(reserve.mock.calls[0][0].limits).toMatchObject({ requireAgeCheck: false })
  })

  it('403 with Korean messages for the age / guardian codes; Claude is not called', async () => {
    const cases: [string, string][] = [
      ['age_check_required', '만 14세 이상인지 먼저 확인해 주세요.'],
      ['child_inactive', '보호자 동의가 끝나야 쓸 수 있어요.'],
      ['guardian_ai_consent_required', 'AI 영수증 인식은 보호자가 허락해야 쓸 수 있어요.'],
    ]
    for (const [code, error] of cases) {
      const usageStore = fakeStore({ reserve: async () => ({ ok: false, code, limit: null, used: null }) })
      const { handler, create } = setup({ getUsageStore: () => usageStore.store })
      const res = await handler(post(validBody))
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error, code })
      expect(create).not.toHaveBeenCalled()
      expect(usageStore.finalize).not.toHaveBeenCalled()
    }
    // A code that only looks like an object key is still a 429 limit code.
    const usageStore = fakeStore({ reserve: async () => ({ ok: false, code: 'toString', limit: null, used: null }) })
    expect((await setup({ getUsageStore: () => usageStore.store }).handler(post(validBody))).status).toBe(429)
  })

  it('503 usage_unavailable when the store is missing or reserve throws; Claude is not called', async () => {
    for (const getUsageStore of [
      () => null,
      () => {
        throw new Error('bad url')
      },
      () => fakeStore({ reserve: async () => Promise.reject(new Error('db down')) }).store,
    ]) {
      const { handler, create } = setup({ getUsageStore })
      const res = await handler(post(validBody))
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'AI 인식을 잠시 쓸 수 없어요.', code: 'usage_unavailable' })
      expect(create).not.toHaveBeenCalled()
    }
  })

  it('429 service_paused when disabled, without reserving', async () => {
    const { handler, create, reserve } = setup({}, { disabled: true })
    const res = await handler(post(validBody))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: '지금은 AI 인식을 잠시 쉬고 있어요.', code: 'service_paused' })
    expect(reserve).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('records each image of a partial failure and returns the mapped error', async () => {
    let call = 0
    const { client } = fakeClient(async () => {
      call++
      if (call === 2) throw new Anthropic.APIConnectionTimeoutError()
      if (call === 3) return message({ usage, stop_reason: 'refusal', content: [] })
      return message({ usage }, okText)
    })
    const { handler, finalize, reserve } = setup({ getClient: () => client })
    const body = { ...validBody, images: [validBody.images[0], validBody.images[0], validBody.images[0]] }
    const res = await handler(post(body))
    expect(res.status).toBe(503) // first failure by image order: the timeout
    expect(reserve.mock.calls[0][0].images).toBe(3)
    const rows = finalize.mock.calls[0][0]
    expect(rows.map((r) => [r.id, r.status, r.billable, r.error_code])).toEqual([
      ['row-0', 'success', true, null],
      ['row-1', 'failed', true, 'timeout'],
      ['row-2', 'failed', true, 'refusal'],
    ])
    expect(rows[1].cost_krw).toBe(worstCaseCostKrw('claude-opus-5-5', 16000, 1330))
    expect(rows[2].cost_krw).toBe(rows[0].cost_krw)
  })

  it('does not bill API status errors', async () => {
    const { client } = fakeClient(async () => {
      throw apiError(529, 'overloaded_error')
    })
    const { handler, finalize } = setup({ getClient: () => client })
    expect((await handler(post(validBody))).status).toBe(503)
    expect(finalize.mock.calls[0][0][0]).toMatchObject({ status: 'failed', billable: false, cost_krw: 0, error_code: 'overloaded' })
  })

  it('still answers 200 when finalize fails', async () => {
    const usageStore = fakeStore({ finalize: async () => Promise.reject(new Error('db down')) })
    const { handler } = setup({ getUsageStore: () => usageStore.store })
    const res = await handler(post(validBody))
    expect(res.status).toBe(200)
    expect(usageStore.finalize).toHaveBeenCalledTimes(1)
  })

  it('answers 200 without waiting forever for a stuck finalize', async () => {
    vi.useFakeTimers()
    try {
      const usageStore = fakeStore({ finalize: () => new Promise<void>(() => {}) })
      const { handler } = setup({ getUsageStore: () => usageStore.store })
      const pending = handler(post(validBody))
      await vi.advanceTimersByTimeAsync(FINALIZE_TIMEOUT_MS + 10)
      expect((await pending).status).toBe(200)
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses the configured model / effort / maxTokens; no fallback param for Haiku', async () => {
    const { handler, create, reserve } = setup({}, { model: 'claude-haiku-5-5', effort: 'low', maxTokens: 8000 })
    expect((await handler(post(validBody))).status).toBe(200)
    const params = create.mock.calls[0][0] as Record<string, unknown>
    expect(params).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 8000, output_config: { effort: 'low' } })
    expect(params).not.toHaveProperty('fallbacks')
    expect(params).not.toHaveProperty('betas')
    expect(reserve.mock.calls[0][0]).toMatchObject({ requestedModel: 'claude-haiku-5-5', reservedCostKrw: worstCaseCostKrw('claude-haiku-5-5', 8000, 1330) })
  })
})
