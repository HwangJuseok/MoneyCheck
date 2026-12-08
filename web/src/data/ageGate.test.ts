import { describe, expect, it, vi } from 'vitest'
import {
  AGE_GATE_KEY,
  AGE_GATE_TTL_MS,
  CHILD_SIGNUP_BLOCKED_MESSAGE,
  CODE_MISMATCH_MESSAGE,
  checkChildInvite,
  claimErrorMessage,
  claimMoveMessage,
  createAgeGate,
  inviteCheckMessage,
  noCodeConfirmMessage,
  normalizeChildCode,
  parseAgeStatus,
  parseStoredAgeGate,
  postChildClaim,
  readAgeGate,
  readCachedAgeStatus,
  resolveAgeAfterLogin,
  saveAgeGate,
  writeCachedAgeStatus,
  type ClaimResult,
  type RpcCall,
} from './ageGate'
import { createMemoryStorage } from './storage'

const NOW = 1_800_000_000_000

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function rpcWith(table: Record<string, unknown | Error>): RpcCall & { calls: [string, Record<string, unknown> | undefined][] } {
  const calls: [string, Record<string, unknown> | undefined][] = []
  const fn = (async (name: string, args?: Record<string, unknown>) => {
    calls.push([name, args])
    const value = table[name]
    if (value instanceof Error) throw value
    return value
  }) as RpcCall & { calls: typeof calls }
  fn.calls = calls
  return fn
}

const status = (s: string, extra: Record<string, unknown> = {}) => ({ status: s, confirmed_at: null, can_self_confirm: false, child: null, ...extra })

describe('stored answer (mc.ageGate)', () => {
  it('saves and reads within 30 minutes', () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'ab12-cd34ef', NOW)
    expect(readAgeGate(storage, NOW + 60_000)).toEqual({ answer: 'child', code: 'AB12CD34EF', at: NOW })
    saveAgeGate(storage, 'adult', 'IGNORED', NOW)
    expect(readAgeGate(storage, NOW)).toEqual({ answer: 'adult', code: null, at: NOW })
  })
  it('ignores and removes an expired or broken answer', () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'adult', null, NOW)
    expect(readAgeGate(storage, NOW + AGE_GATE_TTL_MS)).toBeNull()
    expect(storage.getItem(AGE_GATE_KEY)).toBeNull()
    storage.setItem(AGE_GATE_KEY, '{nope')
    expect(readAgeGate(storage, NOW)).toBeNull()
  })
  it('rejects future timestamps and unknown answers', () => {
    expect(parseStoredAgeGate({ answer: 'adult', code: null, at: NOW + 1 }, NOW)).toBeNull()
    expect(parseStoredAgeGate({ answer: 'teen', code: null, at: NOW }, NOW)).toBeNull()
    expect(parseStoredAgeGate({ answer: 'adult', at: 'x' }, NOW)).toBeNull()
    expect(parseStoredAgeGate({ answer: 'adult', code: null, at: NOW - AGE_GATE_TTL_MS + 1 }, NOW)).not.toBeNull()
  })
})

describe('pure helpers', () => {
  it('normalizes the 10-character code', () => {
    expect(normalizeChildCode(' ab-12 cd34efGH99 ')).toBe('AB12CD34EF')
  })
  it('parses my_age_status', () => {
    expect(parseAgeStatus(status('adult', { confirmed_at: '2026-12-08T00:00:00Z' }))).toEqual({
      status: 'adult',
      confirmedAt: '2026-12-08T00:00:00Z',
      canSelfConfirm: false,
      child: null,
    })
    expect(parseAgeStatus([status('child', { can_self_confirm: true, child: { ai_consent: true } })])).toEqual({
      status: 'child',
      confirmedAt: null,
      canSelfConfirm: true,
      child: { aiConsent: true },
    })
    expect(parseAgeStatus(status('child'))?.child).toEqual({ aiConsent: false })
    expect(parseAgeStatus({ status: 'weird' })).toBeNull()
    expect(parseAgeStatus(null)).toBeNull()
  })
  it('caches a known status per user only', () => {
    const storage = createMemoryStorage()
    writeCachedAgeStatus(storage, 'u1', { status: 'child', confirmedAt: null, canSelfConfirm: false, child: { aiConsent: true } })
    expect(readCachedAgeStatus(storage, 'u1')?.child).toEqual({ aiConsent: true })
    expect(readCachedAgeStatus(storage, 'u2')).toBeNull()
    writeCachedAgeStatus(storage, 'u1', null)
    expect(readCachedAgeStatus(storage, 'u1')).toBeNull()
  })
  it('"코드가 없어요" confirm text: exactly one note for other members / sole member / not known', () => {
    expect(noCodeConfirmMessage(false)).toBe('보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요. 가족 가계부는 그대로 남아요.')
    expect(noCodeConfirmMessage(true)).toBe('보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요. 혼자 쓰는 가계부라 가계부와 내역도 함께 지워져요.')
    expect(noCodeConfirmMessage(null)).toBe('보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요. 혼자 쓰는 가계부라면 가계부와 내역도 함께 지워져요.')
    expect(noCodeConfirmMessage(null, false)).toBe('보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요.')
    expect(claimMoveMessage(true)).toBe('지금 가계부에 혼자라 보호자의 가계부로 옮기면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요.')
    expect(claimMoveMessage(false)).toBe('보호자의 가계부로 옮겨요. 지금 가계부와 내역은 남은 가족에게 그대로 남아요.')
    expect(claimMoveMessage(null)).toContain('혼자라면')
    expect(CHILD_SIGNUP_BLOCKED_MESSAGE).toBe('보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.')
  })
  it('claim error messages', () => {
    const fail = (code: string | null, s: number | null) => ({ ok: false as const, code, status: s, accountDeleted: false })
    expect(claimErrorMessage(fail('invalid_code', 400))).toBe(CODE_MISMATCH_MESSAGE)
    expect(claimErrorMessage(fail('expired_code', 400))).toBe(CODE_MISMATCH_MESSAGE)
    expect(claimErrorMessage(fail('delete_confirm_required', 409))).toBe(CODE_MISMATCH_MESSAGE)
    expect(claimErrorMessage(fail(null, 429))).toBe('잠시 뒤에 다시 시도해 주세요.')
    expect(claimErrorMessage(fail('claim_unavailable', 503))).toBe('지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
    expect(claimErrorMessage(fail(null, null))).toBe('지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
  })
})

describe('requests', () => {
  it('child-invite-check: valid / invalid / unavailable / rate limited', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { valid: true }))
    expect(await checkChildInvite('ab12cd34ef', fetchImpl as unknown as typeof fetch)).toBe('valid')
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/child-invite-check')
    expect(JSON.parse(init.body as string)).toEqual({ code: 'AB12CD34EF' })
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()

    const answer = (s: number, body: unknown) => (async () => jsonResponse(s, body)) as unknown as typeof fetch
    expect(await checkChildInvite('x', answer(200, { valid: false }))).toBe('invalid')
    expect(await checkChildInvite('x', answer(503, { code: 'check_unavailable' }))).toBe('unavailable')
    expect(await checkChildInvite('x', answer(429, { code: 'rate_limited' }))).toBe('rateLimited')
    expect(await checkChildInvite('x', (async () => Promise.reject(new Error('offline'))) as unknown as typeof fetch)).toBe('unavailable')
    expect(inviteCheckMessage('invalid')).toBe('코드가 맞지 않아요. 보호자에게 다시 물어봐 주세요.')
    expect(inviteCheckMessage('valid')).toBeNull()
  })
  it('child-claim sends the bearer token and parses the result', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: true, householdId: 'h1' }))
    expect(await postChildClaim('tok', 'ab12cd34ef', true, false, fetchImpl as unknown as typeof fetch)).toEqual({ ok: true, householdId: 'h1' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/child-claim')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toEqual({ code: 'AB12CD34EF', deleteIfInvalid: true, confirmDelete: false })

    const deleted = (async () => jsonResponse(403, { code: 'child_invite_required', accountDeleted: true })) as unknown as typeof fetch
    expect(await postChildClaim('tok', null, true, true, deleted)).toEqual({ ok: false, code: 'child_invite_required', status: 403, accountDeleted: true })
    const confirmNeeded = (async () => jsonResponse(409, { code: 'delete_confirm_required' })) as unknown as typeof fetch
    expect(await postChildClaim('tok', null, true, false, confirmNeeded)).toEqual({
      ok: false,
      code: 'delete_confirm_required',
      status: 409,
      accountDeleted: false,
    })
  })
})

describe('resolveAgeAfterLogin', () => {
  const okClaim = vi.fn(async (): Promise<ClaimResult> => ({ ok: true, householdId: 'h' }))

  it('known status → ready and the stored answer is removed', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'adult', null, NOW)
    const rpc = rpcWith({ my_age_status: status('adult') })
    const result = await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim: okClaim })
    expect(result).toMatchObject({ kind: 'ready', info: { status: 'adult' } })
    expect(storage.getItem(AGE_GATE_KEY)).toBeNull()
    expect(rpc.calls.map((c) => c[0])).toEqual(['my_age_status'])
  })

  it('unknown + stored adult → confirm_age_14_plus', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'adult', null, NOW)
    const rpc = rpcWith({ my_age_status: status('unknown'), confirm_age_14_plus: status('adult') })
    const result = await resolveAgeAfterLogin({ rpc, storage, now: NOW + 1000, claim: okClaim })
    expect(result).toMatchObject({ kind: 'ready', info: { status: 'adult' } })
    expect(rpc.calls[1]).toEqual(['confirm_age_14_plus', { p_source: 'web' }])
    expect(storage.getItem(AGE_GATE_KEY)).toBeNull()
  })

  it('unknown + stored child → child-claim {code, deleteIfInvalid:true} → child', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    let calls = 0
    const rpc = (async (name: string) => {
      if (name === 'my_household') return null
      if (name !== 'my_age_status') throw new Error('unexpected')
      calls += 1
      return calls === 1 ? status('unknown') : status('child', { child: { ai_consent: false } })
    }) as RpcCall
    const claim = vi.fn(async (): Promise<ClaimResult> => ({ ok: true, householdId: 'h' }))
    const result = await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })
    expect(claim).toHaveBeenCalledWith('AB12CD34EF', true, false)
    expect(result).toMatchObject({ kind: 'ready', info: { status: 'child', child: { aiConsent: false } } })
    expect(storage.getItem(AGE_GATE_KEY)).toBeNull()
  })

  it('stored child while already in a 가계부 (or not known) → ask with the code prefilled, no claim', async () => {
    for (const household of [{ id: 'h-old', members: [] }, new Error('offline')]) {
      const storage = createMemoryStorage()
      saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
      const rpc = rpcWith({ my_age_status: status('unknown'), my_household: household })
      const claim = vi.fn(async (): Promise<ClaimResult> => ({ ok: true, householdId: 'h' }))
      expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })).toEqual({
        kind: 'ask',
        prefill: { answer: 'child', code: 'AB12CD34EF', error: null },
      })
      expect(claim).not.toHaveBeenCalled()
      expect(storage.getItem(AGE_GATE_KEY)).toBeNull()
    }
  })

  it('stored child that the server refuses to delete without confirmation → ask with the code and the mismatch message', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    const rpc = rpcWith({ my_age_status: status('unknown'), my_household: null })
    const claim = async (): Promise<ClaimResult> => ({ ok: false, code: 'delete_confirm_required', status: 409, accountDeleted: false })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })).toEqual({
      kind: 'ask',
      prefill: { answer: 'child', code: 'AB12CD34EF', error: CODE_MISMATCH_MESSAGE },
    })
  })

  it('stored child whose claim deleted the account → deleted', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    const rpc = rpcWith({ my_age_status: status('unknown'), my_household: null })
    const claim = async (): Promise<ClaimResult> => ({ ok: false, code: 'child_invite_required', status: 403, accountDeleted: true })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })).toEqual({ kind: 'deleted' })
  })

  it('stored child with a refused code (not deleted) → ask with the code prefilled', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    const rpc = rpcWith({ my_age_status: status('unknown'), my_household: null })
    const claim = async (): Promise<ClaimResult> => ({ ok: false, code: 'invalid_code', status: 400, accountDeleted: false })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })).toEqual({
      kind: 'ask',
      prefill: { answer: 'child', code: 'AB12CD34EF', error: CODE_MISMATCH_MESSAGE },
    })
  })

  it('already_adult → ready with the server status', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    let calls = 0
    const rpc = (async (name: string) => (name === 'my_household' ? null : ++calls === 1 ? status('unknown') : status('adult'))) as RpcCall
    const claim = async (): Promise<ClaimResult> => ({ ok: false, code: 'already_adult', status: 409, accountDeleted: false })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim })).toMatchObject({ kind: 'ready', info: { status: 'adult' } })
  })

  it('unknown and nothing stored (existing user) → ask', async () => {
    const rpc = rpcWith({ my_age_status: status('unknown') })
    expect(await resolveAgeAfterLogin({ rpc, storage: createMemoryStorage(), now: NOW, claim: okClaim })).toEqual({ kind: 'ask', prefill: null })
  })

  it('expired stored answer counts as nothing stored', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'adult', null, NOW)
    const rpc = rpcWith({ my_age_status: status('unknown') })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW + AGE_GATE_TTL_MS + 1, claim: okClaim })).toEqual({ kind: 'ask', prefill: null })
  })

  it('RPC failure → pass this launch, the stored answer is kept for the next try', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'adult', null, NOW)
    const rpc = rpcWith({ my_age_status: new Error('function my_age_status does not exist') })
    expect(await resolveAgeAfterLogin({ rpc, storage, now: NOW, claim: okClaim })).toEqual({ kind: 'pass' })
    expect(storage.getItem(AGE_GATE_KEY)).not.toBeNull()
    const rpc2 = rpcWith({ my_age_status: status('unknown'), confirm_age_14_plus: new Error('network') })
    expect(await resolveAgeAfterLogin({ rpc: rpc2, storage, now: NOW, claim: okClaim })).toEqual({ kind: 'pass' })
  })
})

describe('createAgeGate', () => {
  const okFetch = (async () => jsonResponse(200, { ok: true, householdId: 'h' })) as unknown as typeof fetch

  it('no cached status: blocks while checking, then ready (status cached)', async () => {
    const storage = createMemoryStorage()
    const gate = createAgeGate({ rpc: rpcWith({ my_age_status: status('adult') }), storage, getToken: async () => 't', now: () => NOW })
    const started = gate.start('U1')
    expect(gate.store.getState()).toMatchObject({ userId: 'u1', phase: 'checking', blocking: true })
    expect(await started).toBe('continue')
    expect(gate.store.getState()).toMatchObject({ phase: 'ready', status: 'adult', blocking: false })
    expect(readCachedAgeStatus(storage, 'u1')?.status).toBe('adult')
    expect(await gate.start('u1')).toBe('continue')
  })

  it('cached status: continues right away, refreshes in the background', async () => {
    const storage = createMemoryStorage()
    writeCachedAgeStatus(storage, 'u1', { status: 'child', confirmedAt: null, canSelfConfirm: false, child: { aiConsent: false } })
    const gate = createAgeGate({
      rpc: rpcWith({ my_age_status: status('child', { child: { ai_consent: true } }) }),
      storage,
      getToken: async () => 't',
      now: () => NOW,
    })
    const started = gate.start('u1')
    expect(gate.store.getState()).toMatchObject({ phase: 'checking', blocking: false, status: 'child' })
    expect(await started).toBe('continue')
    await vi.waitFor(() => expect(gate.store.getState().phase).toBe('ready'))
    expect(gate.store.getState().child).toEqual({ aiConsent: true })
  })

  it('existing user → ask; 14+ answer confirms and becomes ready', async () => {
    const rpc = rpcWith({ my_age_status: status('unknown'), confirm_age_14_plus: status('adult') })
    const gate = createAgeGate({ rpc, storage: createMemoryStorage(), getToken: async () => 't', now: () => NOW })
    expect(await gate.start('u1')).toBe('stop')
    expect(gate.store.getState().phase).toBe('ask')
    expect(await gate.confirmAdult()).toEqual({ ok: true })
    expect(gate.store.getState()).toMatchObject({ phase: 'ready', status: 'adult' })
  })

  it('ask → wrong code shows the message without deleting (deleteIfInvalid false)', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(400, { code: 'invalid_code' }))
    const gate = createAgeGate({
      rpc: rpcWith({ my_age_status: status('unknown') }),
      storage: createMemoryStorage(),
      getToken: async () => 't',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    })
    await gate.start('u1')
    expect(await gate.claimCode('AB12CD34EF')).toEqual({ ok: false, message: CODE_MISMATCH_MESSAGE })
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(init.body as string)).toEqual({ code: 'AB12CD34EF', deleteIfInvalid: false, confirmDelete: false })
    expect(await gate.claimCode('SHORT')).toEqual({ ok: false, message: CODE_MISMATCH_MESSAGE })
  })

  it('ask → valid code becomes child', async () => {
    let calls = 0
    const rpc = (async () => (++calls === 1 ? status('unknown') : status('child'))) as RpcCall
    const gate = createAgeGate({ rpc, storage: createMemoryStorage(), getToken: async () => 't', fetchImpl: okFetch, now: () => NOW })
    await gate.start('u1')
    expect(await gate.claimCode('AB12CD34EF')).toEqual({ ok: true })
    expect(gate.store.getState()).toMatchObject({ phase: 'ready', status: 'child' })
  })

  it('"코드가 없어요" → claim {code:null, deleteIfInvalid:true, confirmDelete:true} → deleted', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(403, { code: 'child_invite_required', accountDeleted: true }))
    const gate = createAgeGate({
      rpc: rpcWith({ my_age_status: status('unknown') }),
      storage: createMemoryStorage(),
      getToken: async () => 't',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => NOW,
    })
    await gate.start('u1')
    expect(await gate.deleteWithoutCode()).toEqual({ ok: false, deleted: true })
    const init = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(init.body as string)).toEqual({ code: null, deleteIfInvalid: true, confirmDelete: true })
  })

  it('fresh login answer that the server rejects by deleting → start() says deleted', async () => {
    const storage = createMemoryStorage()
    saveAgeGate(storage, 'child', 'AB12CD34EF', NOW)
    const fetchImpl = (async () => jsonResponse(403, { code: 'child_invite_required', accountDeleted: true })) as unknown as typeof fetch
    const gate = createAgeGate({
      rpc: rpcWith({ my_age_status: status('unknown'), my_household: null }),
      storage,
      getToken: async () => 't',
      fetchImpl,
      now: () => NOW,
    })
    expect(await gate.start('u1')).toBe('deleted')
  })

  it('RPC failure → ready with nothing known (passes this launch)', async () => {
    const gate = createAgeGate({
      rpc: rpcWith({ my_age_status: new Error('offline') }),
      storage: createMemoryStorage(),
      getToken: async () => 't',
      now: () => NOW,
    })
    expect(await gate.start('u1')).toBe('continue')
    expect(gate.store.getState()).toMatchObject({ phase: 'ready', status: null })
  })

  it('sign-out resets the state', async () => {
    const gate = createAgeGate({ rpc: rpcWith({ my_age_status: status('adult') }), storage: createMemoryStorage(), getToken: async () => 't' })
    await gate.start('u1')
    gate.setUser(null)
    expect(gate.store.getState()).toMatchObject({ userId: null, phase: 'idle', status: null })
  })
})
