import { describe, expect, it, vi } from 'vitest'
import {
  AI_CONSENT_DECLINED_KEY,
  aiConsentDecision,
  createAiConsent,
  isConsentCurrent,
  parseAiConsent,
  type AiConsentRecord,
  type RpcCall,
} from './consent'
import { createMemoryStorage } from './storage'

const granted = (version: number | null = 1): AiConsentRecord => ({ granted: true, version, grantedAt: '2026-12-08T00:00:00Z' })
const notGranted: AiConsentRecord = { granted: false, version: null, grantedAt: null }

describe('parseAiConsent', () => {
  it('reads an object or a one-row array', () => {
    expect(parseAiConsent({ granted: true, version: 1, granted_at: 'x' })).toEqual({ granted: true, version: 1, grantedAt: 'x' })
    expect(parseAiConsent([{ granted: true, version: '2', granted_at: null }])).toEqual({ granted: true, version: 2, grantedAt: null })
  })
  it('treats anything else as not granted', () => {
    expect(parseAiConsent(null)).toEqual(notGranted)
    expect(parseAiConsent([])).toEqual(notGranted)
    expect(parseAiConsent({ granted: 'yes' })).toEqual(notGranted)
  })
})

describe('aiConsentDecision', () => {
  it('granted for the current version', () => {
    expect(aiConsentDecision(granted(1), false, 1)).toBe('granted')
    expect(aiConsentDecision(granted(2), true, 1)).toBe('granted')
    expect(isConsentCurrent(granted(1), 1)).toBe(true)
  })
  it('asks again when the granted version is too low', () => {
    expect(aiConsentDecision(granted(1), false, 2)).toBe('ask')
    expect(aiConsentDecision(granted(null), false, 1)).toBe('ask')
  })
  it('asks when never granted or revoked, unless declined on this device', () => {
    expect(aiConsentDecision(null, false)).toBe('ask')
    expect(aiConsentDecision({ granted: false, version: 1, grantedAt: null }, false)).toBe('ask')
    expect(aiConsentDecision({ granted: false, version: 1, grantedAt: null }, true)).toBe('declined')
    expect(aiConsentDecision(null, true)).toBe('declined')
  })
})

function setup(serverRecord: AiConsentRecord | 'fail' = notGranted, opts: { setFails?: boolean; declined?: boolean } = {}) {
  const storage = createMemoryStorage()
  if (opts.declined) storage.setItem(AI_CONSENT_DECLINED_KEY, '1')
  let record = serverRecord
  const rpc = vi.fn<RpcCall>(async (fn, args) => {
    if (fn === 'my_ai_consent') {
      if (record === 'fail') throw new Error('function my_ai_consent does not exist')
      return { granted: record.granted, version: record.version, granted_at: record.grantedAt }
    }
    if (fn === 'set_ai_consent') {
      if (opts.setFails) throw new Error('nope')
      record = { granted: args?.p_granted === true, version: args?.p_version as number, grantedAt: null }
      return { granted: record.granted, version: record.version, granted_at: null }
    }
    throw new Error(`unexpected ${fn}`)
  })
  const api = createAiConsent({ rpc, storage, version: 1 })
  return { api, rpc, storage }
}

describe('createAiConsent', () => {
  it('loads the record when a user signs in and clears it on sign-out', async () => {
    const { api, rpc } = setup(granted())
    api.setUser('USER-1')
    await api.refresh()
    expect(api.store.getState()).toMatchObject({ userId: 'user-1', status: 'ready', record: granted() })
    expect(rpc).toHaveBeenCalledWith('my_ai_consent')
    api.setUser(null)
    expect(api.store.getState()).toMatchObject({ userId: null, record: null, status: 'idle' })
  })

  it('granted → cloud without asking', async () => {
    const { api } = setup(granted())
    api.setUser('u')
    const ask = vi.fn()
    expect(await api.ensure(ask)).toBe('cloud')
    expect(ask).not.toHaveBeenCalled()
  })

  it('signed out → local without asking', async () => {
    const { api } = setup(granted())
    const ask = vi.fn()
    expect(await api.ensure(ask)).toBe('local')
    expect(ask).not.toHaveBeenCalled()
  })

  it('agree → set_ai_consent(true, version, web) → cloud', async () => {
    const { api, rpc, storage } = setup(notGranted)
    api.setUser('u')
    expect(await api.ensure(async () => 'agree')).toBe('cloud')
    expect(rpc).toHaveBeenCalledWith('set_ai_consent', { p_granted: true, p_version: 1, p_source: 'web' })
    expect(isConsentCurrent(api.store.getState().record, 1)).toBe(true)
    expect(storage.getItem(AI_CONSENT_DECLINED_KEY)).toBeNull()
  })

  it('decline → device flag, later runs stay local without asking', async () => {
    const { api, storage } = setup(notGranted)
    api.setUser('u')
    expect(await api.ensure(async () => 'decline')).toBe('local')
    expect(storage.getItem(AI_CONSENT_DECLINED_KEY)).toBe('1')
    const ask = vi.fn()
    expect(await api.ensure(ask)).toBe('local')
    expect(ask).not.toHaveBeenCalled()
  })

  it('cancel stops the run without remembering anything', async () => {
    const { api, storage } = setup(notGranted)
    api.setUser('u')
    expect(await api.ensure(async () => 'cancel')).toBe('cancel')
    expect(storage.getItem(AI_CONSENT_DECLINED_KEY)).toBeNull()
  })

  it('revoked or older version → asks again', async () => {
    const revoked = setup({ granted: false, version: 1, grantedAt: null })
    revoked.api.setUser('u')
    const ask = vi.fn(async () => 'cancel' as const)
    await revoked.api.ensure(ask)
    expect(ask).toHaveBeenCalledTimes(1)

    const old = setup(granted(0))
    old.api.setUser('u')
    const ask2 = vi.fn(async () => 'cancel' as const)
    await old.api.ensure(ask2)
    expect(ask2).toHaveBeenCalledTimes(1)
  })

  it('RPC failure (migration missing) counts as not granted and does not throw', async () => {
    const { api } = setup('fail', { setFails: true })
    api.setUser('u')
    await api.refresh()
    expect(api.store.getState()).toMatchObject({ status: 'error', record: null })
    expect(await api.ensure(async () => 'agree')).toBe('saveFailed')
  })

  it('settings toggle: on clears the declined flag, off sets it', async () => {
    const { api, storage } = setup(notGranted, { declined: true })
    api.setUser('u')
    expect(api.store.getState().declined).toBe(true)
    await api.setConsent(true)
    expect(storage.getItem(AI_CONSENT_DECLINED_KEY)).toBeNull()
    expect(api.store.getState()).toMatchObject({ declined: false, record: { granted: true, version: 1 } })
    await api.setConsent(false)
    expect(storage.getItem(AI_CONSENT_DECLINED_KEY)).toBe('1')
    expect(isConsentCurrent(api.store.getState().record)).toBe(false)
  })

  it('setConsent throws when the RPC fails', async () => {
    const { api } = setup(notGranted, { setFails: true })
    api.setUser('u')
    await expect(api.setConsent(true)).rejects.toThrow()
  })

  it('markRequired (403 consent_required) → not granted, then re-reads the server', async () => {
    const { api, rpc } = setup(granted())
    api.setUser('u')
    await api.refresh()
    rpc.mockClear()
    api.markRequired()
    expect(isConsentCurrent(api.store.getState().record)).toBe(false)
    expect(rpc).toHaveBeenCalledWith('my_ai_consent')
  })
})
