import { describe, expect, it, vi } from 'vitest'
import { createUsageStore, createUsageStoreFromEnv, type FinalizeRow, type RpcClient } from './usageStore'

const args = {
  userId: 'u1',
  feature: 'receipt_ocr' as const,
  images: 2,
  requestedModel: 'claude-opus-5-5',
  reservedCostKrw: 468.16,
  limits: { userDailyImages: 20 },
  requestId: '00000000-0000-4000-8000-000000000001',
}

function fakeRpc(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn(async () => result)
  return { client: { rpc } as unknown as RpcClient, rpc }
}

describe('usageStore', () => {
  it('calls ai_usage_reserve with the contract parameters and maps the result', async () => {
    const { client, rpc } = fakeRpc({ data: { ok: true, ids: ['a', 'b'], household_id: 'h', usage_day: '2026-12-08' }, error: null })
    expect(await createUsageStore(client).reserve(args)).toEqual({ ok: true, ids: ['a', 'b'], householdId: 'h', usageDay: '2026-12-08' })
    expect(rpc).toHaveBeenCalledWith('ai_usage_reserve', {
      p_user_id: 'u1',
      p_feature: 'receipt_ocr',
      p_images: 2,
      p_requested_model: 'claude-opus-5-5',
      p_reserved_cost_krw: 468.16,
      p_limits: { userDailyImages: 20 },
      p_request_id: '00000000-0000-4000-8000-000000000001',
    })
  })

  it('maps a limit rejection and throws on errors or bad shapes', async () => {
    const limited = fakeRpc({ data: { ok: false, code: 'household_monthly', limit: 300, used: '300' }, error: null })
    expect(await createUsageStore(limited.client).reserve(args)).toEqual({ ok: false, code: 'household_monthly', limit: 300, used: 300 })
    await expect(createUsageStore(fakeRpc({ data: null, error: { message: 'x' } }).client).reserve(args)).rejects.toThrow('ai_usage_reserve failed')
    await expect(createUsageStore(fakeRpc({ data: { ok: true, ids: ['a'] }, error: null }).client).reserve(args)).rejects.toThrow()
    await expect(createUsageStore(fakeRpc({ data: 'nope', error: null }).client).reserve(args)).rejects.toThrow()
  })

  it('finalize passes the rows and throws on error', async () => {
    const row = { id: 'a', status: 'success' } as FinalizeRow
    const ok = fakeRpc({ data: null, error: null })
    await createUsageStore(ok.client).finalize([row])
    expect(ok.rpc).toHaveBeenCalledWith('ai_usage_finalize', { p_rows: [row] })
    await createUsageStore(ok.client).finalize([])
    expect(ok.rpc).toHaveBeenCalledTimes(1)
    await expect(createUsageStore(fakeRpc({ data: null, error: { message: 'x' } }).client).finalize([row])).rejects.toThrow('ai_usage_finalize failed')
  })

  it('sends the consent settings inside p_limits and maps consent_required', async () => {
    const { client, rpc } = fakeRpc({ data: { ok: false, code: 'consent_required', limit: null, used: null }, error: null })
    const limits = { userDailyImages: 20, requireConsent: true, consentMinVersion: 1 }
    expect(await createUsageStore(client).reserve({ ...args, limits })).toEqual({ ok: false, code: 'consent_required', limit: null, used: null })
    expect(rpc).toHaveBeenCalledWith('ai_usage_reserve', expect.objectContaining({ p_limits: limits }))
  })

  it('sends requireAgeCheck inside p_limits and passes the 0005 codes through', async () => {
    for (const code of ['age_check_required', 'child_inactive', 'guardian_ai_consent_required']) {
      const { client, rpc } = fakeRpc({ data: { ok: false, code, limit: null, used: null }, error: null })
      const limits = { userDailyImages: 20, requireConsent: true, consentMinVersion: 1, requireAgeCheck: true }
      expect(await createUsageStore(client).reserve({ ...args, limits })).toEqual({ ok: false, code, limit: null, used: null })
      expect(rpc).toHaveBeenCalledWith('ai_usage_reserve', expect.objectContaining({ p_limits: limits }))
    }
  })

  it('createUsageStoreFromEnv returns null without the URL or the secret key', () => {
    expect(createUsageStoreFromEnv({})).toBeNull()
    expect(createUsageStoreFromEnv({ SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(createUsageStoreFromEnv({ SUPABASE_SECRET_KEY: 'sb_secret_x' })).toBeNull()
    expect(createUsageStoreFromEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x' })).not.toBeNull()
  })

  it('adds only the database error code to the failure message', async () => {
    const missing = fakeRpc({ data: null, error: { code: 'PGRST202', message: 'secret details' } })
    await expect(createUsageStore(missing.client).reserve(args)).rejects.toThrow('ai_usage_reserve failed (code PGRST202)')
    const err = await createUsageStore(missing.client).reserve(args).catch((e: Error) => e)
    expect(String((err as Error).message)).not.toContain('secret')
  })
})
