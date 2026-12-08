import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG } from './aiConfig'
import { DEFAULT_PLAN_LIMITS, loadBillingConfig } from './billingConfig'
import { createOcrHandler, createRateLimiter, type HandlerDeps } from './ocrCore'
import type { PlanId } from './payments/types'
import { worstCaseCostKrw } from './pricing'
import { ocrPlanDeps, type SubscriptionStore } from './subscriptionStore'
import type { ReserveArgs, ReserveResult, UsageStore } from './usageStore'

// Plan limits in /api/ocr (docs/SUBSCRIPTION_PLAN.md §1-2). The existing ocrCore tests cover the
// handler without plans; these pin that "payments off" is byte-for-byte today's behavior.

const be16 = (v: number) => [(v >> 8) & 0xff, v & 0xff]
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...be16(16)]),
  Buffer.from('JFIF\0', 'latin1'),
  Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0]),
  Buffer.from([0xff, 0xc0, ...be16(17), 8, ...be16(1600), ...be16(1200), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
  Buffer.from([0xff, 0xd9]),
]).toString('base64')
const validBody = {
  images: [{ mediaType: 'image/jpeg', data: JPEG }],
  today: '2026-12-07',
  selectedDate: '2026-12-05',
  categories: [{ key: '식비', name: '식비', kind: '지출' }],
}
const okMessage = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [{ type: 'text', text: '{"transactions":[],"imageKind":"other"}', citations: null }],
  stop_reason: 'end_turn',
  stop_details: null,
  stop_sequence: null,
  usage: {},
}

const TODAY_LIMITS = { ...DEFAULT_AI_CONFIG.limits, requireConsent: true, consentMinVersion: 1, requireAgeCheck: true }

function setup(over: Partial<HandlerDeps> = {}, reserveResult?: ReserveResult) {
  const create = vi.fn(async () => okMessage)
  const client = { beta: { messages: { create } } } as unknown as Anthropic
  const reserve = vi.fn(
    async (a: ReserveArgs): Promise<ReserveResult> =>
      reserveResult ?? { ok: true, ids: Array.from({ length: a.images }, (_, i) => `row-${i}`), householdId: 'h1', usageDay: '2026-12-08' },
  )
  const store: UsageStore = { reserve, finalize: vi.fn(async () => {}) }
  const deps: HandlerDeps = {
    verifyUser: async (token) => (token === 'good' ? 'user-1' : null),
    getClient: () => client,
    getUsageStore: () => store,
    rateLimiter: createRateLimiter(),
    config: { ...DEFAULT_AI_CONFIG, model: 'claude-opus-5-5' },
    newRequestId: () => '00000000-0000-4000-8000-000000000001',
    ...over,
  }
  return { handler: createOcrHandler(deps), reserve, create }
}

const post = () =>
  new Request('https://x.test/api/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer good' },
    body: JSON.stringify(validBody),
  })

const planStore = (plan: PlanId | Error) => {
  const forUser = vi.fn(async () => {
    if (plan instanceof Error) throw plan
    return { householdId: 'h1', plan, entitled: plan === 'plus', status: plan === 'plus' ? 'active' : 'none', periodEnd: null }
  })
  return { store: { forUser } as unknown as SubscriptionStore, forUser }
}

describe('ocr plan limits: payments off (default)', () => {
  it('ocrPlanDeps gives nothing and never touches the subscription store', () => {
    const getStore = vi.fn(() => planStore('plus').store)
    for (const env of [{}, { PAYMENTS_ENABLED: '0' }, { PAYMENTS_ENABLED: 'yes' }, { PAYMENTS_ENABLED: 'on' }, { PAYMENTS_ENABLED: '' }]) {
      const deps = ocrPlanDeps(loadBillingConfig(env), getStore)
      expect(deps).toEqual({})
      expect('getPlan' in deps).toBe(false)
    }
    expect(getStore).not.toHaveBeenCalled()
  })

  it('reserve gets exactly today’s arguments and getPlan is never called', async () => {
    const getStore = vi.fn(() => planStore('free').store)
    const { handler, reserve } = setup(ocrPlanDeps(loadBillingConfig({ PLAN_AI_LIMITS: '{"free":{"householdMonthlyImages":1}}' }), getStore))
    expect((await handler(post())).status).toBe(200)
    expect(reserve.mock.calls[0][0]).toStrictEqual({
      userId: 'user-1',
      feature: 'receipt_ocr',
      images: 1,
      requestedModel: 'claude-opus-5-5',
      reservedCostKrw: worstCaseCostKrw('claude-opus-5-5', 16000, 1330),
      limits: TODAY_LIMITS,
      requestId: '00000000-0000-4000-8000-000000000001',
    })
    expect(getStore).not.toHaveBeenCalled()
  })

  it('429 bodies are today’s (no plan / upgrade fields)', async () => {
    for (const code of ['household_monthly', 'user_monthly', 'user_daily']) {
      const { handler } = setup({}, { ok: false, code, limit: 300, used: 300 })
      const res = await handler(post())
      expect(res.status).toBe(429)
      const body = (await res.json()) as Record<string, unknown>
      expect(Object.keys(body).sort()).toEqual(['code', 'error', 'limit'])
      expect(body.code).toBe(code)
    }
  })
})

describe('ocr plan limits: payments on', () => {
  const on = { PAYMENTS_ENABLED: '1' }

  it('free → 30 / 30 and plus → 200 / 200 over AI_LIMITS; other limits unchanged', async () => {
    for (const [plan, monthly] of [['free', 30], ['plus', 200]] as const) {
      const { store, forUser } = planStore(plan)
      const { handler, reserve } = setup(ocrPlanDeps(loadBillingConfig(on), () => store))
      expect((await handler(post())).status).toBe(200)
      expect(forUser).toHaveBeenCalledWith('user-1')
      expect(reserve.mock.calls[0][0].limits).toStrictEqual({ ...TODAY_LIMITS, householdMonthlyImages: monthly, userMonthlyImages: monthly })
    }
  })

  it('PLAN_AI_LIMITS overrides the plan defaults (validated like AI_LIMITS)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const config = loadBillingConfig({ ...on, PLAN_AI_LIMITS: '{"plus":{"householdMonthlyImages":500,"userMonthlyImages":-1},"gold":{}}' })
    expect(config.planLimits).toEqual({ free: DEFAULT_PLAN_LIMITS.free, plus: { householdMonthlyImages: 500, userMonthlyImages: 200 } })
    expect(warn).toHaveBeenCalledTimes(2) // invalid value, unknown plan
    warn.mockRestore()
    const { handler, reserve } = setup(ocrPlanDeps(config, () => planStore('plus').store))
    expect((await handler(post())).status).toBe(200)
    expect(reserve.mock.calls[0][0].limits).toMatchObject({ householdMonthlyImages: 500, userMonthlyImages: 200, userDailyImages: 20 })
  })

  it('a failed plan lookup (or no store) is 503 usage_unavailable; nothing is reserved, Claude is not called', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const getStore of [() => planStore(new Error('PGRST202')).store, () => null]) {
      const { handler, reserve, create } = setup(ocrPlanDeps(loadBillingConfig(on), getStore))
      const res = await handler(post())
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'AI 인식을 잠시 쓸 수 없어요.', code: 'usage_unavailable' })
      expect(reserve).not.toHaveBeenCalled()
      expect(create).not.toHaveBeenCalled()
    }
    warn.mockRestore()
  })

  it('only free + household_monthly / user_monthly 429 carry plan "free" and upgrade true', async () => {
    const cases: [PlanId, string, boolean][] = [
      ['free', 'household_monthly', true],
      ['free', 'user_monthly', true],
      ['free', 'user_daily', false],
      ['free', 'household_daily', false],
      ['plus', 'household_monthly', false],
      ['plus', 'user_monthly', false],
    ]
    for (const [plan, code, upgrade] of cases) {
      const { handler } = setup(ocrPlanDeps(loadBillingConfig(on), () => planStore(plan).store), { ok: false, code, limit: 30, used: 30 })
      const res = await handler(post())
      expect(res.status).toBe(429)
      const body = (await res.json()) as Record<string, unknown>
      if (upgrade) expect(body).toEqual({ error: expect.any(String), code, limit: 30, plan: 'free', upgrade: true })
      else expect(Object.keys(body).sort()).toEqual(['code', 'error', 'limit'])
    }
  })

  it('403 age / consent codes are unchanged with plans on', async () => {
    const { handler } = setup(ocrPlanDeps(loadBillingConfig(on), () => planStore('free').store), { ok: false, code: 'consent_required', limit: null, used: null })
    const res = await handler(post())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'AI 인식 동의가 필요해요.', code: 'consent_required' })
  })
})
