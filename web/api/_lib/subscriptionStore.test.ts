import { describe, expect, it, vi } from 'vitest'
import type { PaymentEvent } from './payments/types'
import { createSubscriptionStore, createSubscriptionStoreFromEnv, SubscriptionStoreError, type SubscriptionClient } from './subscriptionStore'

function fakeClient(rpcResult: { data: unknown; error: unknown }, rowResult: { data: unknown; error: unknown } = { data: null, error: null }) {
  const rpc = vi.fn(async () => rpcResult)
  const calls: { table: string; columns: string; column: string; value: string }[] = []
  const client: SubscriptionClient = {
    rpc,
    from: (table) => ({
      select: (columns) => ({
        eq: (column, value) => ({
          maybeSingle: async () => {
            calls.push({ table, columns, column, value })
            return rowResult
          },
        }),
      }),
    }),
  }
  return { client, rpc, calls }
}

const event: PaymentEvent = {
  provider: 'toss',
  eventId: 'evt-1',
  type: 'payment.done',
  householdId: 'h1',
  userId: 'u1',
  amountKrw: 4900,
  change: null,
  raw: { orderId: 'o1' },
}

describe('subscriptionStore', () => {
  it('forUser maps mc_subscription_for_user; plus only while entitled', async () => {
    const { client, rpc } = fakeClient({ data: { household_id: 'h1', plan: 'plus', entitled: true, status: 'active', period_end: '2027-01-08T00:00:00Z' }, error: null })
    expect(await createSubscriptionStore(client).forUser('u1')).toEqual({ householdId: 'h1', plan: 'plus', entitled: true, status: 'active', periodEnd: '2027-01-08T00:00:00Z' })
    expect(rpc).toHaveBeenCalledWith('mc_subscription_for_user', { p_user_id: 'u1' })

    const expired = fakeClient({ data: { household_id: 'h1', plan: 'plus', entitled: false, status: 'expired', period_end: null }, error: null })
    expect((await createSubscriptionStore(expired.client).forUser('u1')).plan).toBe('free')
    const none = fakeClient({ data: { household_id: null, plan: 'free', entitled: false, status: 'none', period_end: null }, error: null })
    expect(await createSubscriptionStore(none.client).forUser('u1')).toEqual({ householdId: null, plan: 'free', entitled: false, status: 'none', periodEnd: null })
  })

  it('errors carry the function name, the pg code and the raised SQL code — never the message', async () => {
    const { client } = fakeClient({ data: null, error: { code: 'P0001', message: 'household_not_found' } })
    const error = await createSubscriptionStore(client)
      .apply({ householdId: 'h1', status: 'active', billingPeriod: 'monthly', periodStart: 'a', periodEnd: 'b', cancelAtPeriodEnd: false, purchaserUserId: null }, 'web_toss')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SubscriptionStoreError)
    expect((error as SubscriptionStoreError).raised).toBe('household_not_found')
    expect((error as Error).message).toBe('mc_subscription_apply failed (code P0001)')

    const missing = fakeClient({ data: null, error: { code: 'PGRST202', message: 'Could not find the function secret detail' } })
    const e2 = (await createSubscriptionStore(missing.client).forUser('u1').catch((e: unknown) => e)) as SubscriptionStoreError
    expect(e2.message).toBe('mc_subscription_for_user failed (code PGRST202)')
    expect(e2.message).not.toContain('secret')
    expect(e2.raised).toBeNull()
  })

  it('apply / record / finish send the 0006 parameters', async () => {
    const { client, rpc } = fakeClient({ data: { id: '7c0c0c0c-0000-4000-8000-000000000001', duplicate: false }, error: null })
    const store = createSubscriptionStore(client)
    const change = { householdId: 'h1', status: 'active' as const, billingPeriod: 'yearly' as const, periodStart: '2026-12-08T00:00:00.000Z', periodEnd: '2027-12-08T00:00:00.000Z', cancelAtPeriodEnd: false, purchaserUserId: 'u1' }
    await store.apply(change, 'web_toss')
    expect(rpc).toHaveBeenLastCalledWith('mc_subscription_apply', {
      p_household_id: 'h1',
      p_status: 'active',
      p_source: 'web_toss',
      p_billing_period: 'yearly',
      p_period_start: '2026-12-08T00:00:00.000Z',
      p_period_end: '2027-12-08T00:00:00.000Z',
      p_cancel_at_period_end: false,
      p_purchaser_user_id: 'u1',
    })
    expect(await store.recordEvent(event)).toEqual({ id: '7c0c0c0c-0000-4000-8000-000000000001', duplicate: false })
    expect(rpc).toHaveBeenLastCalledWith('mc_payment_event_record', {
      p_provider: 'toss',
      p_event_id: 'evt-1',
      p_event_type: 'payment.done',
      p_household_id: 'h1',
      p_user_id: 'u1',
      p_amount_krw: 4900,
      p_payload: { orderId: 'o1' },
    })
    await store.finishEvent('7c0c0c0c-0000-4000-8000-000000000001', 'applied', null)
    expect(rpc).toHaveBeenLastCalledWith('mc_payment_event_finish', { p_id: '7c0c0c0c-0000-4000-8000-000000000001', p_status: 'applied', p_error_code: null })

    const bad = fakeClient({ data: { id: 'x' }, error: null })
    await expect(createSubscriptionStore(bad.client).recordEvent(event)).rejects.toThrow('unexpected shape')
  })

  it('ageStatus reads user_age_checks.is_14_plus (no row = unchecked); sourceOf reads household_subscriptions', async () => {
    const child = fakeClient({ data: null, error: null }, { data: { is_14_plus: false }, error: null })
    expect(await createSubscriptionStore(child.client).ageStatus('u1')).toBe('child')
    expect(child.calls).toEqual([{ table: 'user_age_checks', columns: 'is_14_plus', column: 'user_id', value: 'u1' }])
    expect(await createSubscriptionStore(fakeClient({ data: null, error: null }, { data: { is_14_plus: true }, error: null }).client).ageStatus('u1')).toBe('adult')
    expect(await createSubscriptionStore(fakeClient({ data: null, error: null }).client).ageStatus('u1')).toBe('unchecked')
    await expect(createSubscriptionStore(fakeClient({ data: null, error: null }, { data: { is_14_plus: 'yes' }, error: null }).client).ageStatus('u1')).rejects.toThrow(
      'unexpected shape',
    )
    await expect(createSubscriptionStore(fakeClient({ data: null, error: null }, { data: null, error: { code: '42501' } }).client).ageStatus('u1')).rejects.toThrow(
      'user_age_checks lookup failed (code 42501)',
    )

    const src = fakeClient({ data: null, error: null }, { data: { source: 'ios_appstore' }, error: null })
    expect(await createSubscriptionStore(src.client).sourceOf('h1')).toBe('ios_appstore')
    expect(src.calls[0]).toEqual({ table: 'household_subscriptions', columns: 'source', column: 'household_id', value: 'h1' })
    expect(await createSubscriptionStore(fakeClient({ data: null, error: null }).client).sourceOf('h1')).toBeNull()
  })

  it('FromEnv is null without the service key', () => {
    expect(createSubscriptionStoreFromEnv({})).toBeNull()
    expect(createSubscriptionStoreFromEnv({ SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
  })
})
