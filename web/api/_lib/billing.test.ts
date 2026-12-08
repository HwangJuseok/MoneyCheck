import { describe, expect, it, vi } from 'vitest'
import { createBillingHandler, createBillingWebhookHandler, processEvent, type BillingDeps, type WebhookDeps } from './billing'
import { createRateLimiter } from './ocrCore'
import { createMockProvider, MOCK_SIGNATURE_HEADER, signMockWebhook } from './payments/mock'
import { createProviderRegistry, type ProviderLookup } from './payments/registry'
import { PaymentError, type PaymentEvent, type PaymentProvider, type ProviderId, type SubscriptionChange } from './payments/types'
import { SubscriptionStoreError, type SubscriptionSource, type SubscriptionStore } from './subscriptionStore'

const NOW = Date.parse('2026-12-08T03:00:00.000Z')
const HH = 'hh-1'
const ADULT = 'user-adult'
const CHILD = 'user-child'
const LONER = 'user-no-household'
const UNCHECKED = 'user-no-age-check'

/** In-memory imitation of the 0006 functions (same duplicate / entitled / exception rules). */
function fakeStore(now = () => NOW) {
  const households = new Set([HH])
  const members = new Map([[ADULT, HH], [CHILD, HH], [UNCHECKED, HH]])
  // user_age_checks.is_14_plus; no entry = the user has not answered the age check
  const ages = new Map<string, boolean>([[ADULT, true], [CHILD, false], [LONER, true]])
  const subs = new Map<string, SubscriptionChange & { source: SubscriptionSource }>()
  const events = new Map<string, { id: string; status: string; errorCode: string | null }>()
  let seq = 0
  const log: string[] = []

  const store = {
    forUser: vi.fn(async (userId: string) => {
      const householdId = members.get(userId) ?? null
      const sub = householdId ? subs.get(householdId) : undefined
      if (!sub) return { householdId, plan: 'free' as const, entitled: false, status: 'none', periodEnd: null }
      const entitled = (sub.status === 'active' || sub.status === 'grace') && Date.parse(sub.periodEnd) > now()
      return { householdId, plan: entitled ? ('plus' as const) : ('free' as const), entitled, status: entitled ? sub.status : 'expired', periodEnd: sub.periodEnd }
    }),
    ageStatus: vi.fn(async (userId: string) => {
      const is14Plus = ages.get(userId)
      return is14Plus === undefined ? ('unchecked' as const) : is14Plus ? ('adult' as const) : ('child' as const)
    }),
    sourceOf: vi.fn(async (householdId: string) => subs.get(householdId)?.source ?? null),
    apply: vi.fn(async (change: SubscriptionChange, source: SubscriptionSource) => {
      log.push('apply')
      if (!households.has(change.householdId)) throw new SubscriptionStoreError('mc_subscription_apply failed (code P0001)', 'household_not_found')
      subs.set(change.householdId, { ...change, source })
      return { household_id: change.householdId, plan: 'plus', status: change.status, cancel_at_period_end: change.cancelAtPeriodEnd }
    }),
    recordEvent: vi.fn(async (event: PaymentEvent) => {
      log.push('record')
      const key = `${event.provider}:${event.eventId}`
      const existing = events.get(key)
      if (existing) {
        // received / failed → processed again (0006), applied / ignored → duplicate
        if (existing.status !== 'received' && existing.status !== 'failed') return { id: existing.id, duplicate: true }
        existing.status = 'received'
        existing.errorCode = null
        return { id: existing.id, duplicate: false }
      }
      const id = `evt-${++seq}`
      events.set(key, { id, status: 'received', errorCode: null })
      return { id, duplicate: false }
    }),
    finishEvent: vi.fn(async (id: string | number, status: 'applied' | 'ignored' | 'failed', errorCode: string | null) => {
      log.push(`finish:${status}`)
      const row = [...events.values()].find((e) => e.id === id)
      if (!row) throw new SubscriptionStoreError('mc_payment_event_finish failed (code P0001)', 'event_not_found')
      row.status = status
      row.errorCode = errorCode
    }),
  }
  return { store: store as SubscriptionStore, fns: store, subs, events, households, ages, log }
}

function setup(over: Partial<BillingDeps> = {}, providers?: Partial<Record<ProviderId, PaymentProvider>>) {
  const db = fakeStore()
  const mock = createMockProvider({ secret: 'test-secret', now: () => NOW })
  const map: Partial<Record<ProviderId, PaymentProvider>> = providers ?? { toss: mock }
  const getProvider: ProviderLookup = (id) => map[id] ?? null
  const verifyUser = vi.fn(async (token: string) => (token.startsWith('tok-') ? token.slice(4) : null))
  const getStore = vi.fn(() => db.store)
  const deps: BillingDeps = {
    paymentsEnabled: true,
    verifyUser,
    getStore,
    getProvider,
    rateLimiter: createRateLimiter(),
    appBaseUrl: 'https://app.test',
    ...over,
  }
  const webhookDeps: WebhookDeps = { paymentsEnabled: deps.paymentsEnabled, getStore: deps.getStore, getProvider: deps.getProvider }
  return { billing: createBillingHandler(deps), webhook: createBillingWebhookHandler(webhookDeps), db, mock, verifyUser, getStore }
}

const post = (body: unknown, userId: string | null = ADULT) =>
  new Request('https://x.test/api/billing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(userId ? { Authorization: `Bearer tok-${userId}` } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const hook = (provider: string, rawBody: string, signature?: string) =>
  new Request(`https://x.test/api/billing-webhook?provider=${provider}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(signature !== undefined ? { [MOCK_SIGNATURE_HEADER]: signature } : {}) },
    body: rawBody,
  })

const renewal = (eventId: string) =>
  JSON.stringify({
    events: [
      {
        eventId,
        type: 'subscription.renewed',
        householdId: HH,
        userId: null,
        status: 'active',
        period: 'monthly',
        periodStart: '2027-01-08T00:00:00.000Z',
        periodEnd: '2027-02-08T00:00:00.000Z',
        amountKrw: 4900,
      },
    ],
  })

const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {})

describe('payments off', () => {
  it('both endpoints answer 404 payments_disabled before reading the token or the body', async () => {
    const { billing, webhook, verifyUser, getStore } = setup({ paymentsEnabled: false })
    for (const req of [post({ action: 'checkout', period: 'monthly' }), new Request('https://x.test/api/billing', { method: 'GET' }), post('not json', null)]) {
      const res = await billing(req)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: '지원하지 않는 기능이에요.', code: 'payments_disabled' })
      expect(req.bodyUsed).toBe(false)
    }
    const req = hook('toss', renewal('e1'), 'x')
    const res = await webhook(req)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: '지원하지 않는 기능이에요.', code: 'payments_disabled' })
    expect(req.bodyUsed).toBe(false)
    expect(verifyUser).not.toHaveBeenCalled()
    expect(getStore).not.toHaveBeenCalled()
  })
})

describe('mock flow: checkout → confirm → webhook (with a duplicate) → cancel', () => {
  it('runs end to end in the 0006 order', async () => {
    const { billing, webhook, db, mock } = setup()

    // checkout
    let res = await billing(post({ action: 'checkout', period: 'monthly' }))
    expect(res.status).toBe(200)
    const checkout = (await res.json()) as { ok: true; checkout: { provider: string; params: Record<string, string> } }
    expect(checkout.checkout).toEqual({
      provider: 'mock',
      params: { orderId: 'mock-order-1', period: 'monthly', amountKrw: '4900', successUrl: 'https://app.test/?billing=success', failUrl: 'https://app.test/?billing=fail' },
    })
    expect(mock.pendingOrders.get('mock-order-1')).toEqual({ householdId: HH, userId: ADULT, period: 'monthly' })

    // confirm
    res = await billing(post({ action: 'confirm', provider: 'toss', receipt: `mock:${checkout.checkout.params.orderId}` }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, duplicate: false, applied: true, subscription: { household_id: HH, status: 'active' } })
    expect(db.log).toEqual(['record', 'apply', 'finish:applied'])
    expect(db.subs.get(HH)).toMatchObject({ status: 'active', billingPeriod: 'monthly', source: 'web_toss', purchaserUserId: ADULT, periodEnd: '2027-01-08T03:00:00.000Z' })
    expect(await db.store.forUser(ADULT)).toMatchObject({ plan: 'plus', entitled: true })

    // already subscribed: a second checkout is 409; reusing the receipt is refused by the provider
    res = await billing(post({ action: 'checkout', period: 'yearly' }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'already_subscribed' })
    const warn = quiet()
    res = await billing(post({ action: 'confirm', provider: 'toss', receipt: 'mock:mock-order-1' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'bad_request' })
    warn.mockRestore()

    // webhook (renewal), then the same delivery again → duplicate, not applied twice
    const body = renewal('renew-2027-01')
    res = await webhook(hook('toss', body, signMockWebhook(body, 'test-secret')))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, applied: 1, duplicates: 0 })
    expect(db.subs.get(HH)?.periodEnd).toBe('2027-02-08T00:00:00.000Z')
    db.log.length = 0
    res = await webhook(hook('toss', body, signMockWebhook(body, 'test-secret')))
    expect(await res.json()).toEqual({ ok: true, applied: 0, duplicates: 1 })
    expect(db.log).toEqual(['record'])
    expect(db.fns.apply).toHaveBeenCalledTimes(2)

    // cancel → cancel at period end, still entitled until then
    db.log.length = 0
    res = await billing(post({ action: 'cancel' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, applied: true, subscription: { cancel_at_period_end: true } })
    expect(db.log).toEqual(['record', 'apply', 'finish:applied'])
    expect(db.subs.get(HH)).toMatchObject({ status: 'active', cancelAtPeriodEnd: true, periodEnd: '2027-02-08T00:00:00.000Z' })
    expect([...db.events.values()].map((e) => e.status)).toEqual(['applied', 'applied', 'applied'])
  })
})

describe('POST /api/billing', () => {
  it('405 / 401 / 400 before the database', async () => {
    const { billing, getStore } = setup()
    const get = await billing(new Request('https://x.test/api/billing', { method: 'GET' }))
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST')
    expect(await (await billing(post({ action: 'cancel' }, null))).json()).toMatchObject({ code: 'unauthorized' })
    expect((await billing(new Request('https://x.test/api/billing', { method: 'POST', headers: { Authorization: 'Bearer nope' }, body: '{}' }))).status).toBe(401)
    for (const body of ['not json', [], { action: 'refund' }, { action: 'checkout', period: 'weekly' }, { action: 'confirm', provider: 'mock', receipt: 'x' }, { action: 'confirm', provider: 'toss', receipt: '' }, { action: 'confirm', provider: 'toss', receipt: 'x'.repeat(70_000) }]) {
      const res = await billing(post(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'bad_request' })
    }
    expect(getStore).not.toHaveBeenCalled()
  })

  it('403 child_not_allowed for children, 403 not_member without a household', async () => {
    const { billing, db } = setup()
    for (const body of [{ action: 'checkout', period: 'monthly' }, { action: 'confirm', provider: 'toss', receipt: 'mock:x' }, { action: 'cancel' }]) {
      const res = await billing(post(body, CHILD))
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: '만 14세 미만은 구독할 수 없어요.', code: 'child_not_allowed' })
    }
    const res = await billing(post({ action: 'checkout', period: 'monthly' }, LONER))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'not_member' })
    expect(db.fns.recordEvent).not.toHaveBeenCalled()
  })

  it('403 age_check_required without an age check (checkout, confirm, cancel); nothing is recorded', async () => {
    const { billing, db } = setup()
    for (const body of [{ action: 'checkout', period: 'monthly' }, { action: 'confirm', provider: 'toss', receipt: 'mock:x' }, { action: 'cancel' }]) {
      const res = await billing(post(body, UNCHECKED))
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: '만 14세 이상인지 먼저 확인해 주세요.', code: 'age_check_required' })
    }
    expect(db.fns.recordEvent).not.toHaveBeenCalled()
    expect(db.fns.forUser).not.toHaveBeenCalled()
    // once the user answers "14 or older" the same request goes through
    db.ages.set(UNCHECKED, true)
    expect((await billing(post({ action: 'checkout', period: 'monthly' }, UNCHECKED))).status).toBe(200)
  })

  it('503 billing_unavailable when the age check lookup fails', async () => {
    const warn = quiet()
    const failing = fakeStore()
    failing.fns.ageStatus.mockRejectedValue(new SubscriptionStoreError('user_age_checks lookup failed (code 42501)'))
    const res = await setup({ getStore: () => failing.store }).billing(post({ action: 'checkout', period: 'monthly' }))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'billing_unavailable' })
    warn.mockRestore()
  })

  it('429 rate_limited per user', async () => {
    const { billing } = setup({ rateLimiter: createRateLimiter(1) })
    expect((await billing(post({ action: 'checkout', period: 'monthly' }))).status).toBe(200)
    const res = await billing(post({ action: 'checkout', period: 'monthly' }))
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ code: 'rate_limited' })
  })

  it('503 billing_unavailable without a store, when auth or the lookup fails', async () => {
    const warn = quiet()
    const failing = fakeStore()
    failing.fns.forUser.mockRejectedValue(new SubscriptionStoreError('mc_subscription_for_user failed (code PGRST202)'))
    for (const over of [
      { getStore: () => null },
      {
        getStore: () => {
          throw new Error('bad url')
        },
      },
      { verifyUser: async () => Promise.reject(new Error('down')) },
      { getStore: () => failing.store },
    ] as Partial<BillingDeps>[]) {
      const res = await setup(over).billing(post({ action: 'checkout', period: 'monthly' }))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'billing_unavailable' })
    }
    warn.mockRestore()
  })

  it('cancel: 400 without an active subscription or for a manual grant; App Store → 501 (stub)', async () => {
    const { billing, db } = setup(undefined, { toss: createMockProvider(), appstore: createProviderRegistry()('appstore')! })
    expect(await (await billing(post({ action: 'cancel' }))).json()).toMatchObject({ code: 'bad_request', error: '구독 중인 요금제가 없어요.' })
    const base = { householdId: HH, status: 'active' as const, billingPeriod: 'monthly' as const, periodStart: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z', cancelAtPeriodEnd: false, purchaserUserId: null }
    db.subs.set(HH, { ...base, source: 'manual' })
    expect(await (await billing(post({ action: 'cancel' }))).json()).toMatchObject({ code: 'bad_request', error: '이 요금제는 여기서 해지할 수 없어요.' })
    db.subs.set(HH, { ...base, source: 'ios_appstore' })
    const res = await billing(post({ action: 'cancel' }))
    expect(res.status).toBe(501)
    expect(await res.json()).toEqual({ error: '결제는 아직 준비 중이에요.', code: 'not_implemented' })
  })

  it('an event for another household is refused and not recorded', async () => {
    const warn = quiet()
    const sneaky: PaymentProvider = {
      ...createMockProvider(),
      id: 'mock',
      verifyReceipt: async () => ({ provider: 'mock', eventId: 'x', type: 'payment.done', householdId: 'hh-other', userId: ADULT, amountKrw: 4900, change: null, raw: {} }),
    }
    const { billing, db } = setup(undefined, { toss: sneaky })
    const res = await billing(post({ action: 'confirm', provider: 'toss', receipt: 'r' }))
    expect(res.status).toBe(400)
    expect(db.fns.recordEvent).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('a deleted household (household_not_found) → 403 not_member, the event is finished as failed', async () => {
    const { billing, db } = setup()
    const warn = quiet()
    await billing(post({ action: 'checkout', period: 'yearly' }))
    db.households.delete(HH)
    const res = await billing(post({ action: 'confirm', provider: 'toss', receipt: 'mock:mock-order-1' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'not_member' })
    expect([...db.events.values()]).toEqual([{ id: 'evt-1', status: 'failed', errorCode: 'household_not_found' }])
    warn.mockRestore()
  })
})

describe('stubs and the real registry', () => {
  it('the registry never gives the mock; toss / appstore stubs throw not_implemented', async () => {
    const registry = createProviderRegistry()
    expect(registry('mock')).toBeNull()
    expect(registry('toss')).toBe(registry('toss'))
    for (const id of ['toss', 'appstore'] as const) {
      const provider = registry(id)!
      expect(provider.id).toBe(id)
      const calls = [
        provider.createCheckout({ householdId: HH, userId: ADULT, period: 'monthly', successUrl: 's', failUrl: 'f' }),
        provider.verifyReceipt({ householdId: HH, userId: ADULT, receipt: 'r' }),
        provider.handleWebhook({ headers: new Headers(), rawBody: '{}' }),
        provider.cancel({ householdId: HH, userId: ADULT }),
      ]
      for (const call of calls) {
        const error = await call.catch((e: unknown) => e)
        expect(error).toBeInstanceOf(PaymentError)
        expect((error as PaymentError).code).toBe('not_implemented')
      }
    }
  })

  it('with the real registry every billing action and webhook is 501 not_implemented', async () => {
    const registry = createProviderRegistry()
    const { billing, webhook, db } = setup({ getProvider: registry })
    for (const body of [{ action: 'checkout', period: 'monthly' }, { action: 'confirm', provider: 'toss', receipt: 'k' }, { action: 'confirm', provider: 'appstore', receipt: 'jws' }]) {
      const res = await billing(post(body))
      expect(res.status).toBe(501)
      expect(await res.json()).toEqual({ error: '결제는 아직 준비 중이에요.', code: 'not_implemented' })
    }
    const warn = quiet()
    for (const provider of ['toss', 'appstore']) {
      const res = await webhook(hook(provider, '{}'))
      expect(res.status).toBe(501)
      expect(await res.json()).toMatchObject({ code: 'not_implemented' })
    }
    warn.mockRestore()
    expect(db.fns.recordEvent).not.toHaveBeenCalled()
  })
})

describe('POST /api/billing-webhook', () => {
  it('400 invalid_signature for a bad signature (mock HMAC and a fake provider); nothing is recorded', async () => {
    const warn = quiet()
    const body = renewal('e1')
    const { webhook, db } = setup()
    for (const sig of [undefined, '', 'deadbeef', signMockWebhook(body, 'other-secret')]) {
      const res = await webhook(hook('toss', body, sig))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: '서명을 확인하지 못했어요.', code: 'invalid_signature' })
    }
    const fake: PaymentProvider = {
      ...createMockProvider(),
      id: 'mock',
      handleWebhook: async () => {
        throw new PaymentError('invalid_signature')
      },
    }
    const other = setup(undefined, { appstore: fake })
    const res = await other.webhook(hook('appstore', '{"signedPayload":"x.y.z"}'))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'invalid_signature' })
    expect(db.fns.recordEvent).not.toHaveBeenCalled()
    expect(other.db.fns.recordEvent).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('405 for GET, 400 for a missing / unknown / mock provider, 503 without a store', async () => {
    const { webhook } = setup()
    expect((await webhook(new Request('https://x.test/api/billing-webhook?provider=toss'))).status).toBe(405)
    for (const q of ['', '?provider=mock', '?provider=paypal']) {
      const res = await webhook(new Request(`https://x.test/api/billing-webhook${q}`, { method: 'POST', body: '{}' }))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'bad_request' })
    }
    const warn = quiet()
    const res = await setup({ getStore: () => null }).webhook(hook('toss', '{}', 'x'))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'billing_unavailable' })
    warn.mockRestore()
  })

  it('an event without a change is recorded and finished as ignored; a transient apply error is 503', async () => {
    const { webhook, db } = setup()
    const info = JSON.stringify({ events: [{ eventId: 'test-1', type: 'TEST' }] })
    let res = await webhook(hook('toss', info, signMockWebhook(info, 'test-secret')))
    expect(await res.json()).toEqual({ ok: true, applied: 0, duplicates: 0 })
    expect(db.log).toEqual(['record', 'finish:ignored'])

    const warn = quiet()
    db.fns.apply.mockRejectedValueOnce(new SubscriptionStoreError('mc_subscription_apply failed (code 08006)'))
    const body = renewal('renew-x')
    res = await webhook(hook('toss', body, signMockWebhook(body, 'test-secret')))
    expect(res.status).toBe(503)
    expect([...db.events.values()][1]).toMatchObject({ status: 'failed', errorCode: 'apply_failed' })
    warn.mockRestore()
  })

  it('an event the database cannot record (invalid_event) is skipped', async () => {
    const warn = quiet()
    const { webhook, db } = setup()
    db.fns.recordEvent.mockRejectedValueOnce(new SubscriptionStoreError('mc_payment_event_record failed (code P0001)', 'invalid_event'))
    const body = renewal('r1')
    const res = await webhook(hook('toss', body, signMockWebhook(body, 'test-secret')))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, applied: 0, duplicates: 0 })
    warn.mockRestore()
  })
})

describe('processEvent', () => {
  it('an event left failed is processed again on a retry; an applied one is a duplicate', async () => {
    const warn = quiet()
    const db = fakeStore()
    const change: SubscriptionChange = { householdId: HH, status: 'active', billingPeriod: 'monthly', periodStart: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z', cancelAtPeriodEnd: false, purchaserUserId: null }
    const event: PaymentEvent = { provider: 'mock', eventId: 'retry-1', type: 'payment.done', householdId: HH, userId: null, amountKrw: 4900, change, raw: {} }
    db.fns.apply.mockRejectedValueOnce(new SubscriptionStoreError('mc_subscription_apply failed (code 08006)'))
    await expect(processEvent(db.store, event)).rejects.toThrow(SubscriptionStoreError)
    expect([...db.events.values()]).toEqual([{ id: 'evt-1', status: 'failed', errorCode: 'apply_failed' }])

    expect(await processEvent(db.store, event)).toMatchObject({ duplicate: false, applied: true })
    expect([...db.events.values()]).toEqual([{ id: 'evt-1', status: 'applied', errorCode: null }])
    expect(db.subs.get(HH)).toMatchObject({ status: 'active' })

    expect(await processEvent(db.store, event)).toMatchObject({ duplicate: true, applied: false })
    expect(db.fns.apply).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })


  it('a failed finish does not undo an applied event', async () => {
    const warn = quiet()
    const db = fakeStore()
    db.fns.finishEvent.mockRejectedValueOnce(new SubscriptionStoreError('x', 'event_not_found'))
    const change: SubscriptionChange = { householdId: HH, status: 'grace', billingPeriod: 'monthly', periodStart: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z', cancelAtPeriodEnd: false, purchaserUserId: null }
    const outcome = await processEvent(db.store, { provider: 'mock', eventId: 'g', type: 'grace', householdId: HH, userId: null, amountKrw: null, change, raw: {} })
    expect(outcome).toMatchObject({ duplicate: false, applied: true, failedCode: null })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
