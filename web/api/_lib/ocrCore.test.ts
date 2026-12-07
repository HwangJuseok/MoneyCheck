import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import {
  base64DecodedBytes,
  bearerToken,
  createOcrHandler,
  createRateLimiter,
  extractWithClaude,
  mapError,
  MAX_IMAGE_BYTES,
  parseEffort,
  sanitizeExtraction,
  validateOcrRequest,
  type ClaudeOptions,
  type HandlerDeps,
  type OcrRequest,
} from './ocrCore'

const JPEG = '/9j/AAAA'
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
const options: ClaudeOptions = { model: 'claude-opus-5-5', effort: 'medium', fallbacks: true }

function message(overrides: Partial<Anthropic.Beta.BetaMessage> = {}, text = '{"transactions":[],"imageKind":"other"}') {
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
    expect(validateOcrRequest({ ...validBody, images: [{ mediaType: 'image/png', data: 'iVBORw0KGgoA' }] }).ok).toBe(true)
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

  it('checks stop_reason before reading content', async () => {
    const refusal = fakeClient(async () => message({ stop_reason: 'refusal', content: [] }))
    await expect(extractWithClaude(refusal.client, request.images[0], request, options)).rejects.toMatchObject({ status: 422 })
    const truncated = fakeClient(async () => message({ stop_reason: 'max_tokens' }, '{"transactions":[{"da'))
    await expect(extractWithClaude(truncated.client, request.images[0], request, options)).rejects.toMatchObject({ status: 502 })
    const garbage = fakeClient(async () => message({}, '{"foo":1}'))
    await expect(extractWithClaude(garbage.client, request.images[0], request, options)).rejects.toMatchObject({ status: 502 })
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
  })
})

describe('createOcrHandler', () => {
  const okText = JSON.stringify({
    imageKind: 'card_app',
    transactions: [{ date: '2026-12-04', amount: 4500, type: 'expense', merchant: '감동란', categoryKey: '식비', paymentHint: '체크카드', confidence: 0.9 }],
  })

  function setup(over: Partial<HandlerDeps> = {}) {
    const { client, create } = fakeClient(async () => message({}, okText))
    const deps: HandlerDeps = {
      verifyUser: async (token) => (token === 'good' ? 'user-1' : null),
      getClient: () => client,
      rateLimiter: createRateLimiter(),
      options,
      ...over,
    }
    return { handler: createOcrHandler(deps), create }
  }

  const post = (body: unknown, token: string | null = 'good') =>
    new Request('https://x.test/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

  it('returns results for a valid request', async () => {
    const { handler, create } = setup()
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
  })

  it('rejects non-POST, missing / bad tokens, bad bodies', async () => {
    const { handler, create } = setup()
    expect((await handler(new Request('https://x.test/api/ocr'))).status).toBe(405)
    expect((await handler(post(validBody, null))).status).toBe(401)
    expect((await handler(post(validBody, 'bad'))).status).toBe(401)
    expect((await handler(post('not json'))).status).toBe(400)
    const res = await handler(post({ ...validBody, images: [] }))
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toBe('사진이 없어요.')
    expect(create).not.toHaveBeenCalled()
  })

  it('500 when the API key is missing, 429 over the rate limit, mapped SDK errors', async () => {
    expect((await setup({ getClient: () => null }).handler(post(validBody))).status).toBe(500)

    const limited = setup({ rateLimiter: createRateLimiter(1) })
    expect((await limited.handler(post(validBody))).status).toBe(200)
    expect((await limited.handler(post(validBody))).status).toBe(429)

    const failing = fakeClient(async () => {
      throw apiError(401, 'authentication_error')
    })
    const res = await setup({ getClient: () => failing.client }).handler(post(validBody))
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).toContain('ANTHROPIC_API_KEY')
    expect(text).not.toContain('sk-')
  })
})
