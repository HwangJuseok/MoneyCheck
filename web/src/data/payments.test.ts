import { afterEach, describe, expect, it, vi } from 'vitest'
import { BILLING_NOT_READY } from '../billing/plans'
import { BILLING_ENDPOINT, BillingError, billingErrorMessage, fetchMySubscription, paymentsEnabled, requestBilling } from './payments'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('paymentsEnabled', () => {
  it('is off unless VITE_PAYMENTS_ENABLED is exactly "1"', () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', '')
    expect(paymentsEnabled()).toBe(false)
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true')
    expect(paymentsEnabled()).toBe(false)
    vi.stubEnv('VITE_PAYMENTS_ENABLED', '1')
    expect(paymentsEnabled()).toBe(true)
  })
})

describe('fetchMySubscription', () => {
  it('calls my_subscription() and parses the answer', async () => {
    const rpc = vi.fn(async () => ({ plan: 'free', status: 'none', entitled: false }))
    await expect(fetchMySubscription(rpc)).resolves.toMatchObject({ plan: 'free', status: 'none', entitled: false })
    expect(rpc).toHaveBeenCalledWith('my_subscription')
  })
  it('throws on malformed answers and RPC errors', async () => {
    await expect(fetchMySubscription(async () => null)).rejects.toThrow()
    await expect(
      fetchMySubscription(async () => {
        throw new Error('function my_subscription() does not exist')
      }),
    ).rejects.toThrow()
  })
})

describe('requestBilling', () => {
  it('posts the action with the bearer token', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: true }))
    await expect(requestBilling('tok', { action: 'checkout', period: 'monthly' }, fetchImpl as unknown as typeof fetch)).resolves.toEqual({ ok: true })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(BILLING_ENDPOINT)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(JSON.parse(String(init.body))).toEqual({ action: 'checkout', period: 'monthly' })
  })
  it('501 → "결제는 아직 준비 중이에요."', async () => {
    const fetchImpl = async () => jsonResponse(501, { error: 'not implemented', code: 'not_implemented' })
    const error = await requestBilling('tok', { action: 'cancel' }, fetchImpl as typeof fetch).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(BillingError)
    expect((error as BillingError).message).toBe(BILLING_NOT_READY)
    expect((error as BillingError).status).toBe(501)
  })
  it('maps other failures to Korean messages', async () => {
    const network = await requestBilling('tok', { action: 'cancel' }, (async () => {
      throw new TypeError('offline')
    }) as typeof fetch).catch((e: unknown) => e)
    expect((network as BillingError).status).toBeNull()
    expect(billingErrorMessage('already_subscribed', 409)).toBe('이미 플러스를 이용하고 있어요.')
    expect(billingErrorMessage('child_not_allowed', 403)).toBe('자녀 계정에서는 할 수 없어요. 보호자에게 물어봐 주세요.')
    expect(billingErrorMessage('age_check_required', 403)).toBe('만 14세 이상인지 먼저 확인해 주세요.')
    expect(billingErrorMessage(null, 429)).toBe('잠시 뒤에 다시 시도해 주세요.')
    expect(billingErrorMessage(null, 501)).toBe(BILLING_NOT_READY)
    expect(billingErrorMessage(null, 500)).toBe('지금은 결제를 진행할 수 없어요. 잠시 후 다시 시도해 주세요.')
  })
})
