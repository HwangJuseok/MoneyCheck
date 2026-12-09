import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig'
import {
  CHILD_END_CONFIRM_PHRASE,
  checkBirthYm,
  clientIp,
  consentConfirmEmail,
  createChildClaimHandler,
  createChildConsentHandler,
  createConsentConfirmHandler,
  createInviteCheckHandler,
  DEFAULT_APP_BASE_URL,
  guardianConfirmUrl,
  hashConfirmToken,
  newConfirmToken,
  normalizeBaseUrl,
  raisedCode,
  type ChildAdminClient,
  type ChildUser,
} from './childConsent'
import type { Notifier, NotifyResult } from './notifier'
import { createRateLimiter } from './ocrCore'

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

type Rpc = { data: unknown; error: unknown }
type RpcFn = (args: Record<string, unknown>) => Promise<Rpc>

interface FakeOptions {
  rpc?: Record<string, RpcFn>
  /** user_age_checks lookup per user id: true / false / undefined (no row) / 'error'. */
  age?: Record<string, boolean | 'error' | undefined>
  /** e-mail per user id for auth.admin.getUserById; 'error' → an auth error. */
  emails?: Record<string, string | null | 'error'>
  deleteUser?: () => Promise<{ error: unknown }>
}

const defaultRpc: Record<string, RpcFn> = {
  mc_child_invite_check: async () => ({ data: { valid: true }, error: null }),
  mc_child_claim: async () => ({ data: { ok: true, household_id: 'h1', link_id: 'l1' }, error: null }),
  mc_child_consent_request: async () => ({ data: { link_id: LINK }, error: null }),
  mc_child_consent_retoken: async () => ({ data: null, error: null }),
  mc_child_consent_confirm: async () => ({ data: { ok: true, link_id: LINK, guardian_id: 'guardian-1', already: false }, error: null }),
  mc_child_end: async () => ({ data: { child_user_id: 'child-9' }, error: null }),
  mc_delete_account_data: async () => ({ data: { household_deleted: false }, error: null }),
  mc_age_suspend: async () => ({ data: { result: 'not_existing' }, error: null }),
  mc_suspended_purge: async () => ({ data: { purged: true, reason: null }, error: null }),
  mc_notification_log: async () => ({ data: 'log-id', error: null }),
}

function fakeAdmin(opts: FakeOptions = {}) {
  const order: string[] = []
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    order.push(fn)
    const impl = opts.rpc?.[fn] ?? defaultRpc[fn]
    if (!impl) throw new Error(`unexpected rpc ${fn}`)
    return impl(args)
  })
  const ageLookups: string[] = []
  const from = vi.fn((table: string) => ({
    select: (columns: string) => ({
      eq: (column: string, value: string) => ({
        maybeSingle: async (): Promise<Rpc> => {
          expect([table, columns, column]).toEqual(['user_age_checks', 'is_14_plus', 'user_id'])
          order.push('age')
          ageLookups.push(value)
          const row = opts.age?.[value]
          if (row === 'error') return { data: null, error: { code: '42501', message: 'secret db detail' } }
          return { data: row === undefined ? null : { is_14_plus: row }, error: null }
        },
      }),
    }),
  }))
  const deleteUser = vi.fn(async (id: string) => {
    order.push(`deleteUser:${id}`)
    return opts.deleteUser ? opts.deleteUser() : { error: null }
  })
  const getUserById = vi.fn(async (id: string) => {
    const email = opts.emails?.[id] ?? (id === 'guardian-1' ? 'guardian@example.com' : null)
    if (email === 'error') return { data: { user: null }, error: { code: 'user_not_found', message: 'secret' } }
    return { data: { user: { email } }, error: null }
  })
  const client: ChildAdminClient = { rpc, from, auth: { admin: { deleteUser, getUserById } } }
  const calls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn).map((c) => c[1])
  return { client, rpc, from, deleteUser, getUserById, order, ageLookups, calls }
}

function fakeNotifier(result: NotifyResult = { status: 'sent', provider: 'resend' }) {
  const send = vi.fn(async (message: { to: string; subject: string; text: string }) => {
    void message
    return result
  })
  const notifier: Notifier = { send }
  return { notifier, send }
}

const LINK = '11111111-2222-4333-8444-555555555555'
const TOKEN = 'T'.repeat(43)
const TOKEN_HASH = hashConfirmToken(TOKEN)

const users: Record<string, ChildUser> = {
  guardian: { id: 'guardian-1', email: 'guardian@example.com', fullName: '보호자' },
  child: { id: 'child-1', email: 'kid@example.com', fullName: '아이' },
  noemail: { id: 'guardian-2', email: null, fullName: null },
}

const post = (path: string, body: unknown, opts: { token?: string | null; ip?: string; method?: string } = {}) => {
  const method = opts.method ?? 'POST'
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  if (opts.ip) headers['x-forwarded-for'] = opts.ip
  return new Request(`https://x.test/api/${path}`, {
    method,
    headers,
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })
}

// 2026-12-08 12:00 KST
const NOW = Date.UTC(2026, 11, 8, 3, 0, 0)

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => warn.mockRestore())

const logged = () => JSON.stringify(warn.mock.calls)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

describe('helpers', () => {
  it('checkBirthYm: format, future, under 14 through the birth month of the 14th year (KST)', () => {
    expect(checkBirthYm('2015-03', NOW)).toBe('ok')
    expect(checkBirthYm('2026-12', NOW)).toBe('ok')
    expect(checkBirthYm('2027-01', NOW)).toBe('future')
    expect(checkBirthYm('2012-12', NOW)).toBe('ok')
    expect(checkBirthYm('2012-11', NOW)).toBe('not_under_14')
    expect(checkBirthYm('1990-01', NOW)).toBe('not_under_14')
    for (const bad of [undefined, null, 201503, '2015-3', '2015-13', '2015-00', '15-03', '2015/03', ' 2015-03', '1899-12', '2015-03-01']) {
      expect(checkBirthYm(bad, NOW)).toBe('invalid')
    }
    // 2026-11-30 23:59 KST vs 2026-12-01 00:00 KST
    expect(checkBirthYm('2026-12', Date.UTC(2026, 10, 30, 14, 59))).toBe('future')
    expect(checkBirthYm('2026-12', Date.UTC(2026, 10, 30, 15, 0))).toBe('ok')
    // In January 2027 (KST) a child born 2012-12 is no longer under 14; on 2026-12-31 23:59 KST still is.
    expect(checkBirthYm('2012-12', Date.UTC(2026, 11, 31, 14, 59))).toBe('ok')
    expect(checkBirthYm('2012-12', Date.UTC(2026, 11, 31, 15, 0))).toBe('not_under_14')
  })

  it('tokens are 32 random bytes in base64url; the hash is sha256 hex', () => {
    const a = newConfirmToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(a, 'base64url')).toHaveLength(32)
    expect(newConfirmToken()).not.toBe(a)
    expect(hashConfirmToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('clientIp uses the first x-forwarded-for address', () => {
    const req = (headers: Record<string, string>) => new Request('https://x.test', { headers })
    expect(clientIp(req({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' }))).toBe('1.2.3.4')
    expect(clientIp(req({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8')
    expect(clientIp(req({}))).toBe('unknown')
  })

  it('raisedCode reads only a leading code token', () => {
    expect(raisedCode({ message: 'not_found' })).toBe('not_found')
    expect(raisedCode({ message: 'too_many_children: 5 open' })).toBe('too_many_children')
    expect(raisedCode({ message: 'duplicate key value violates unique constraint' })).toBeNull()
    expect(raisedCode({ code: 'P0001' })).toBeNull()
    expect(raisedCode(null)).toBeNull()
  })

  it('normalizeBaseUrl / guardianConfirmUrl', () => {
    expect(normalizeBaseUrl(undefined)).toBe(DEFAULT_APP_BASE_URL)
    expect(normalizeBaseUrl('ftp://x')).toBe(DEFAULT_APP_BASE_URL)
    expect(normalizeBaseUrl(' https://example.com/ ')).toBe('https://example.com')
    expect(guardianConfirmUrl('https://mnck.vercel.app', 'a-b_c')).toBe('https://mnck.vercel.app/guardian-confirm?token=a-b_c')
  })

  it('the confirm e-mail summarizes purposes, items, retention, the AI choice and how to withdraw', () => {
    const yes = consentConfirmEmail('https://l', true)
    expect(yes.subject).toContain('동의')
    for (const part of ['목적', '수집 항목', '보유 기간', 'AI 영수증 인식', '동의함', '철회 방법', '7일', 'https://l']) expect(yes.text).toContain(part)
    expect(consentConfirmEmail('https://l', false).text).toContain('동의하지 않음')
    expect(consentConfirmEmail('https://l', null).text).not.toMatch(/동의함|동의하지 않음/)
  })
})

// ---------------------------------------------------------------------------
// POST /api/child-invite-check
// ---------------------------------------------------------------------------

describe('child-invite-check', () => {
  const setup = (admin = fakeAdmin(), over: { getServiceClient?: () => ChildAdminClient | null } = {}) => ({
    handler: createInviteCheckHandler({ getServiceClient: () => admin.client, rateLimiter: createRateLimiter(10, 600_000), ...over }),
    ...admin,
  })
  const check = (body: unknown, ip = '1.1.1.1', method = 'POST') => post('child-invite-check', body, { ip, method })

  it('200 valid true / false from mc_child_invite_check (code trimmed)', async () => {
    const { handler, rpc } = setup()
    const res = await handler(check({ code: ' AB12CD34EF ' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ valid: true })
    expect(rpc).toHaveBeenCalledWith('mc_child_invite_check', { p_code: 'AB12CD34EF' })
    // Spaces and hyphens inside are left to mc_child_normalize_code.
    await handler(check({ code: 'ab12-cd34 ef' }))
    expect(rpc).toHaveBeenLastCalledWith('mc_child_invite_check', { p_code: 'ab12-cd34 ef' })

    const no = setup(fakeAdmin({ rpc: { mc_child_invite_check: async () => ({ data: { valid: false }, error: null }) } }))
    expect(await (await no.handler(check({ code: 'AB12CD34EF' }))).json()).toEqual({ valid: false })
  })

  it('a malformed code is invalid without a database call', async () => {
    const { handler, rpc } = setup()
    for (const code of ['', '   ', 'a_b', "x'; drop", 'x'.repeat(41)]) {
      expect(await (await handler(check({ code }))).json()).toEqual({ valid: false })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('405 / 400 bad_request', async () => {
    const { handler, rpc } = setup()
    const res = await handler(check({}, '1.1.1.1', 'GET'))
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST')
    for (const body of ['{bad', '[]', {}, { code: 1 }, { code: null }]) {
      const r = await handler(check(body))
      expect(r.status).toBe(400)
      expect(await r.json()).toMatchObject({ code: 'bad_request' })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('429 rate_limited after 10 requests per IP in 10 minutes; another IP is not affected', async () => {
    const { handler } = setup()
    for (let i = 0; i < 10; i++) expect((await handler(check({ code: 'AB12CD34EF' }, '9.9.9.9, 10.0.0.1'))).status).toBe(200)
    const res = await handler(check({ code: 'AB12CD34EF' }, '9.9.9.9'))
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ code: 'rate_limited' })
    expect((await handler(check({ code: 'AB12CD34EF' }, '8.8.8.8'))).status).toBe(200)
  })

  it('503 check_unavailable without the service client or when the RPC fails / throws', async () => {
    for (const getServiceClient of [() => null, () => { throw new Error('bad url') }]) {
      const res = await setup(fakeAdmin(), { getServiceClient }).handler(check({ code: 'AB12CD34EF' }))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'check_unavailable' })
    }
    for (const impl of [async () => ({ data: null, error: { code: 'PGRST202', message: 'secret' } }), async () => Promise.reject(new Error('secret'))]) {
      const res = await setup(fakeAdmin({ rpc: { mc_child_invite_check: impl } })).handler(check({ code: 'AB12CD34EF' }))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'check_unavailable' })
    }
    expect(logged()).not.toContain('secret')
  })
})

// ---------------------------------------------------------------------------
// POST /api/child-claim
// ---------------------------------------------------------------------------

describe('child-claim', () => {
  const setup = (admin = fakeAdmin(), over: Partial<Parameters<typeof createChildClaimHandler>[0]> = {}) => ({
    handler: createChildClaimHandler({
      verifyUser: async (token) => users[token] ?? null,
      getServiceClient: () => admin.client,
      rateLimiter: createRateLimiter(10, 600_000),
      ...over,
    }),
    ...admin,
  })
  const claim = (body: unknown, token: string | null = 'child', method = 'POST') => post('child-claim', body, { token, method })
  const invalid = (code: string) => ({ mc_child_claim: async () => ({ data: { ok: false, code }, error: null }) })
  const deletionRan = (a: ReturnType<typeof fakeAdmin>) =>
    a.calls('mc_delete_account_data').length > 0 || a.calls('mc_suspended_purge').length > 0 || a.deleteUser.mock.calls.length > 0

  it('200: claims with the code, e-mail and display name', async () => {
    const { handler, rpc } = setup()
    const res = await handler(claim({ code: ' AB12CD34EF ', deleteIfInvalid: true }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, householdId: 'h1' })
    expect(rpc).toHaveBeenCalledWith('mc_child_claim', { p_user_id: 'child-1', p_code: 'AB12CD34EF', p_email: 'kid@example.com', p_display_name: '아이' })
  })

  it('400 invalid_code without deleteIfInvalid: nothing is deleted', async () => {
    for (const code of ['invalid_code', 'expired_code']) {
      const admin = fakeAdmin({ rpc: invalid(code) })
      const res = await setup(admin).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: false }))
      expect(res.status).toBe(400)
      const body = (await res.json()) as Record<string, unknown>
      expect(body.code).toBe('invalid_code')
      expect(body.expired === true).toBe(code === 'expired_code')
      expect(deletionRan(admin)).toBe(false)
      expect(admin.from).not.toHaveBeenCalled()
    }
    // No code and no deleteIfInvalid: nothing to do, no RPC.
    const admin = fakeAdmin()
    const res = await setup(admin).handler(claim({ code: null }))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'invalid_code' })
    expect(admin.rpc).not.toHaveBeenCalled()
  })

  const suspendAs = (data: unknown) => ({ mc_age_suspend: async () => ({ data, error: null }) })

  it('403 child_invite_required + accountDeleted: invalid code + deleteIfInvalid on a brand-new account (not_existing)', async () => {
    const admin = fakeAdmin({ rpc: invalid('invalid_code') })
    const res = await setup(admin).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: '보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.', code: 'child_invite_required', accountDeleted: true })
    expect(admin.calls('mc_age_suspend')).toEqual([{ p_user_id: 'child-1', p_confirm: false, p_source: 'child_claim' }])
    expect(admin.calls('mc_delete_account_data')).toEqual([{ p_user_id: 'child-1', p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD, p_delete_created_rows: DELETE_CREATED_ROWS }])
    // The only age-row read is the re-check right before deleting (after mc_age_suspend), never before it.
    expect(admin.order).toEqual(['mc_child_claim', 'mc_age_suspend', 'age', 'mc_delete_account_data', 'deleteUser:child-1'])
    expect(admin.from).toHaveBeenCalledTimes(1)
  })

  it('403 + accountDeleted: no code + deleteIfInvalid (mc_age_suspend first, claim is not called)', async () => {
    const admin = fakeAdmin()
    const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'child_invite_required', accountDeleted: true })
    expect(admin.order).toEqual(['mc_age_suspend', 'age', 'mc_delete_account_data', 'deleteUser:child-1'])
    expect(admin.calls('mc_age_suspend')).toEqual([{ p_user_id: 'child-1', p_confirm: true, p_source: 'child_claim' }])
    // A malformed code is treated like no code.
    const admin2 = fakeAdmin()
    expect((await setup(admin2).handler(claim({ code: 'a_b!', deleteIfInvalid: true }))).status).toBe(403)
    expect(admin2.calls('mc_child_claim')).toEqual([])
  })

  it('409 age_suspended: an existing account with confirmDelete:true is suspended, not deleted', async () => {
    const data = { result: 'suspended', already: false, suspended_at: '2026-12-09T03:00:00Z', delete_after: '2026-12-16T03:00:00Z', days_left: 7 }
    for (const body of [{ code: null, deleteIfInvalid: true, confirmDelete: true }, { code: 'AB12CD34EF', deleteIfInvalid: true, confirmDelete: true }]) {
      const admin = fakeAdmin({ rpc: { ...invalid('invalid_code'), ...suspendAs(data) } })
      const res = await setup(admin).handler(claim(body))
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({
        error: '나이 확인이 필요해서 가계부를 7일 동안 멈췄어요. 그 안에 나이를 다시 고르거나 보호자 초대 코드를 넣어 주세요.',
        code: 'age_suspended',
        suspended: true,
        deleteAfter: '2026-12-16T03:00:00Z',
        daysLeft: 7,
      })
      expect(admin.calls('mc_age_suspend')).toEqual([{ p_user_id: 'child-1', p_confirm: true, p_source: 'child_claim' }])
      expect(deletionRan(admin)).toBe(false)
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
    // Already suspended (already:true): the same answer; odd fields come back as null.
    const again = fakeAdmin({ rpc: suspendAs({ result: 'suspended', already: true, delete_after: 5, days_left: 'x' }) })
    const r = await setup(again).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(r.status).toBe(409)
    expect(await r.json()).toMatchObject({ code: 'age_suspended', suspended: true, deleteAfter: null, daysLeft: null })
    expect(deletionRan(again)).toBe(false)
  })

  it('409 delete_confirm_required: an existing account without confirmDelete is left as it is', async () => {
    for (const body of [
      { code: 'AB12CD34EF', deleteIfInvalid: true },
      { code: null, deleteIfInvalid: true },
      { code: null, deleteIfInvalid: true, confirmDelete: false },
    ]) {
      const admin = fakeAdmin({ rpc: { ...invalid('invalid_code'), ...suspendAs({ result: 'confirm_required' }) } })
      const res = await setup(admin).handler(claim(body))
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: '계정을 지우기 전에 한 번 더 확인해 주세요.', code: 'delete_confirm_required' })
      expect(admin.calls('mc_age_suspend')).toEqual([{ p_user_id: 'child-1', p_confirm: false, p_source: 'child_claim' }])
      expect(deletionRan(admin)).toBe(false)
    }
  })

  it('403 accountDeleted reason suspend_expired: an expired suspension is purged, then the auth user is deleted', async () => {
    const admin = fakeAdmin({ rpc: suspendAs({ result: 'expired', already: true, days_left: 0 }) })
    const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      error: '보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.',
      code: 'child_invite_required',
      accountDeleted: true,
      reason: 'suspend_expired',
    })
    expect(admin.calls('mc_suspended_purge')).toEqual([{ p_user_id: 'child-1', p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD, p_delete_created_rows: DELETE_CREATED_ROWS }])
    expect(admin.calls('mc_delete_account_data')).toEqual([])
    expect(admin.order).toEqual(['mc_age_suspend', 'mc_suspended_purge', 'deleteUser:child-1'])
  })

  it('expired but mc_suspended_purge keeps the account / fails: no deleteUser', async () => {
    const cases: Array<[Rpc, number, string]> = [
      [{ data: { purged: false, reason: 'adult' }, error: null }, 409, 'already_adult'],
      [{ data: { purged: false, reason: 'child' }, error: null }, 400, 'invalid_code'],
      [{ data: { purged: false, reason: 'not_due' }, error: null }, 500, 'claim_failed'],
      [{ data: null, error: null }, 500, 'claim_failed'],
      [{ data: null, error: { code: 'P0001', message: 'secret' } }, 500, 'claim_failed'],
      [{ data: null, error: { code: 'PGRST202', message: 'secret' } }, 503, 'claim_unavailable'],
    ]
    for (const [answer, status, code] of cases) {
      const admin = fakeAdmin({ rpc: { ...suspendAs({ result: 'expired' }), mc_suspended_purge: async () => answer } })
      const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
      expect(res.status).toBe(status)
      expect(await res.json()).toMatchObject({ code })
      expect(admin.deleteUser).not.toHaveBeenCalled()
      expect(admin.calls('mc_delete_account_data')).toEqual([])
    }
    // deleteUser fails after the purge: 500, retryable (the suspension row stays for the next try / cron).
    const a2 = fakeAdmin({ rpc: suspendAs({ result: 'expired' }), deleteUser: async () => ({ error: { code: 'unexpected_failure', message: 'secret' } }) })
    const r2 = await setup(a2).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(r2.status).toBe(500)
    expect(await r2.json()).toMatchObject({ code: 'claim_failed', retryable: true })
    expect(logged()).not.toContain('secret')
  })

  it('409 already_adult: an account confirmed as 14+ is never deleted', async () => {
    // From mc_child_claim itself.
    const a1 = fakeAdmin({ rpc: invalid('already_adult') })
    const r1 = await setup(a1).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true }))
    expect(r1.status).toBe(409)
    expect(await r1.json()).toMatchObject({ code: 'already_adult' })
    expect(deletionRan(a1)).toBe(false)
    expect(a1.calls('mc_age_suspend')).toEqual([])

    // From mc_age_suspend, with an invalid code or no code, with or without confirmDelete.
    for (const body of [{ code: 'AB12CD34EF', deleteIfInvalid: true }, { code: null, deleteIfInvalid: true, confirmDelete: true }]) {
      const admin = fakeAdmin({ rpc: { ...invalid('invalid_code'), ...suspendAs({ result: 'already_adult' }) } })
      const res = await setup(admin).handler(claim(body))
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ code: 'already_adult' })
      expect(deletionRan(admin)).toBe(false)
    }
  })

  it('400 invalid_code: an existing child account (result child) is not deleted either', async () => {
    for (const [claimCode, expired] of [['invalid_code', false], ['expired_code', true]] as const) {
      const admin = fakeAdmin({ rpc: { ...invalid(claimCode), ...suspendAs({ result: 'child' }) } })
      const res = await setup(admin).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true, confirmDelete: true }))
      expect(res.status).toBe(400)
      const body = (await res.json()) as Record<string, unknown>
      expect(body.code).toBe('invalid_code')
      expect(body.expired === true).toBe(expired)
      expect(deletionRan(admin)).toBe(false)
    }
  })

  it('503 claim_unavailable when mc_age_suspend is missing (0007 not applied): nothing deleted', async () => {
    for (const confirmDelete of [true, false]) {
      const admin = fakeAdmin({ rpc: { mc_age_suspend: async () => ({ data: null, error: { code: 'PGRST202', message: 'secret' } }) } })
      const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete }))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'claim_unavailable' })
      expect(deletionRan(admin)).toBe(false)
    }
    expect(logged()).toContain('PGRST202')
    expect(logged()).not.toContain('secret')
  })

  it('500 claim_failed (retryable) and nothing deleted when mc_age_suspend fails / throws / answers oddly', async () => {
    for (const impl of [
      async () => ({ data: null, error: { code: '42501', message: 'secret db detail' } }),
      async () => Promise.reject(new Error('secret')),
      async () => ({ data: null, error: null }),
      async () => ({ data: { result: 'weird' }, error: null }),
      async () => ({ data: [{ result: 'not_existing' }], error: null }),
    ]) {
      const admin = fakeAdmin({ rpc: { ...invalid('invalid_code'), mc_age_suspend: impl } })
      const res = await setup(admin).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true, confirmDelete: true }))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'claim_failed', retryable: true })
      expect(deletionRan(admin)).toBe(false)
    }
    expect(logged()).toContain('42501')
    expect(logged()).not.toContain('secret')
  })

  it('not_existing but a 14+ answer landed meanwhile (age re-check) → 409 already_adult, nothing deleted', async () => {
    const admin = fakeAdmin({ age: { 'child-1': true } })
    const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'already_adult' })
    expect(deletionRan(admin)).toBe(false)
  })

  it('not_existing but the age re-check fails → 500 claim_failed, nothing deleted', async () => {
    const admin = fakeAdmin({ age: { 'child-1': 'error' } })
    const res = await setup(admin).handler(claim({ code: null, deleteIfInvalid: true, confirmDelete: true }))
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ code: 'claim_failed' })
    expect(deletionRan(admin)).toBe(false)
    expect(logged()).not.toContain('secret')
  })

  it('500 claim_failed when the deletion fails (data RPC or deleteUser)', async () => {
    const a1 = fakeAdmin({ rpc: { mc_delete_account_data: async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }) } })
    const r1 = await setup(a1).handler(claim({ code: null, deleteIfInvalid: true }))
    expect(r1.status).toBe(500)
    expect(await r1.json()).toMatchObject({ code: 'claim_failed', retryable: true })
    expect(a1.deleteUser).not.toHaveBeenCalled()

    const a2 = fakeAdmin({ deleteUser: async () => ({ error: { code: 'unexpected_failure', message: 'secret' } }) })
    const r2 = await setup(a2).handler(claim({ code: null, deleteIfInvalid: true }))
    expect(r2.status).toBe(500)
    expect(await r2.json()).toMatchObject({ code: 'claim_failed', retryable: true })
    expect(logged()).not.toContain('secret')
  })

  it('500 claim_failed when mc_child_claim fails / throws / answers oddly; 503 when it is missing', async () => {
    for (const impl of [
      async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }),
      async () => Promise.reject(new Error('secret')),
      async () => ({ data: { ok: false, code: 'weird' }, error: null }),
      async () => ({ data: null, error: null }),
    ]) {
      const admin = fakeAdmin({ rpc: { mc_child_claim: impl } })
      const res = await setup(admin).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true }))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'claim_failed', retryable: true })
      expect(deletionRan(admin)).toBe(false)
    }
    const missing = fakeAdmin({ rpc: { mc_child_claim: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) } })
    const res = await setup(missing).handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true }))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'claim_unavailable' })
    expect(deletionRan(missing)).toBe(false)
    expect(logged()).not.toContain('secret')
  })

  it('405 / 401 / 503 auth_unavailable / 400 bad_request / 429 / 503 claim_unavailable', async () => {
    const { handler, rpc } = setup()
    expect((await handler(claim({}, 'child', 'GET'))).status).toBe(405)
    for (const token of [null, 'bogus']) {
      const res = await handler(claim({ code: null }, token))
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'unauthorized' })
    }
    const down = setup(fakeAdmin(), { verifyUser: async () => Promise.reject(new Error('down')) })
    const r503 = await down.handler(claim({ code: null }))
    expect(r503.status).toBe(503)
    expect(await r503.json()).toMatchObject({ code: 'auth_unavailable' })
    for (const body of ['{bad', '[1]', { code: 5 }, { code: 'x', deleteIfInvalid: 'yes' }, { code: null, deleteIfInvalid: true, confirmDelete: 'yes' }]) {
      const res = await handler(claim(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'bad_request' })
    }
    expect(rpc).not.toHaveBeenCalled()

    const limited = setup()
    for (let i = 0; i < 10; i++) expect((await limited.handler(claim({ code: 'AB12CD34EF' }))).status).toBe(200)
    const r429 = await limited.handler(claim({ code: 'AB12CD34EF' }))
    expect(r429.status).toBe(429)
    expect(await r429.json()).toMatchObject({ code: 'rate_limited' })

    const noClient = setup(fakeAdmin(), { getServiceClient: () => null })
    const r = await noClient.handler(claim({ code: 'AB12CD34EF', deleteIfInvalid: true }))
    expect(r.status).toBe(503)
    expect(await r.json()).toMatchObject({ code: 'claim_unavailable' })
  })
})

// ---------------------------------------------------------------------------
// POST /api/child-consent
// ---------------------------------------------------------------------------

describe('child-consent', () => {
  const setup = (admin = fakeAdmin(), notify = fakeNotifier(), over: Partial<Parameters<typeof createChildConsentHandler>[0]> = {}) => ({
    handler: createChildConsentHandler({
      verifyUser: async (token) => users[token] ?? null,
      getServiceClient: () => admin.client,
      rateLimiter: createRateLimiter(10, 600_000),
      notifier: notify.notifier,
      appBaseUrl: 'https://mnck.vercel.app',
      now: () => NOW,
      newToken: () => TOKEN,
      ...over,
    }),
    ...admin,
    send: notify.send,
  })
  const consent = (body: unknown, token: string | null = 'guardian', method = 'POST') => post('child-consent', body, { token, method })
  const request = { action: 'request', birthYm: '2016-05', isGuardian: true, aiConsent: true, consentVersion: 1, source: 'web' }
  const end = { action: 'end', linkId: LINK, confirm: CHILD_END_CONFIRM_PHRASE }

  describe('request', () => {
    it('200 sent: the RPC gets only the token hash; the e-mail carries the link; one log row', async () => {
      const { handler, calls, send } = setup()
      const res = await handler(consent(request))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, linkId: LINK, notification: 'sent' })
      expect(calls('mc_child_consent_request')).toEqual([
        { p_guardian_id: 'guardian-1', p_birth_ym: '2016-05', p_ai_consent: true, p_consent_version: 1, p_token_hash: TOKEN_HASH, p_source: 'web' },
      ])
      expect(TOKEN_HASH).toMatch(/^[0-9a-f]{64}$/)
      expect(send).toHaveBeenCalledTimes(1)
      const mail = send.mock.calls[0][0]
      expect(mail.to).toBe('guardian@example.com')
      expect(mail.text).toContain(`https://mnck.vercel.app/guardian-confirm?token=${TOKEN}`)
      expect(mail.text).toContain('동의함')
      expect(calls('mc_notification_log')).toEqual([
        {
          p_kind: 'guardian_consent_confirm',
          p_user_id: 'guardian-1',
          p_link_id: LINK,
          p_to_masked: 'gu***@example.com',
          p_provider: 'resend',
          p_status: 'sent',
          p_error_code: null,
          p_template_version: 1,
        },
      ])
    })

    it('the raw token never reaches any RPC', async () => {
      const admin = fakeAdmin()
      await setup(admin).handler(consent(request))
      await setup(admin).handler(consent({ action: 'resend', linkId: LINK }))
      expect(JSON.stringify(admin.rpc.mock.calls)).not.toContain(TOKEN)
      expect(logged()).not.toContain(TOKEN)
    })

    it('200 pending: no sending configured → logged as pending / none', async () => {
      const { handler, calls } = setup(fakeAdmin(), fakeNotifier({ status: 'pending', provider: 'none' }))
      const res = await handler(consent({ ...request, aiConsent: false, source: undefined }))
      expect(await res.json()).toEqual({ ok: true, linkId: LINK, notification: 'pending' })
      expect(calls('mc_child_consent_request')[0]).toMatchObject({ p_ai_consent: false, p_source: null })
      expect(calls('mc_notification_log')[0]).toMatchObject({ p_provider: 'none', p_status: 'pending', p_error_code: null })
    })

    it('200 failed: a failed send is logged with its code; the consent request still stands', async () => {
      const { handler, calls } = setup(fakeAdmin(), fakeNotifier({ status: 'failed', provider: 'resend', errorCode: 'http_403' }))
      const res = await handler(consent(request))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, linkId: LINK, notification: 'failed' })
      expect(calls('mc_notification_log')[0]).toMatchObject({ p_provider: 'resend', p_status: 'failed', p_error_code: 'http_403' })
    })

    it('a guardian without an e-mail: nothing is sent, logged as failed / no_email', async () => {
      const { handler, calls, send } = setup()
      const res = await handler(consent(request, 'noemail'))
      expect(await res.json()).toMatchObject({ notification: 'failed' })
      expect(send).not.toHaveBeenCalled()
      expect(calls('mc_notification_log')[0]).toMatchObject({ p_to_masked: null, p_provider: 'none', p_status: 'failed', p_error_code: 'no_email' })
    })

    it('a failing log RPC does not change the answer', async () => {
      const admin = fakeAdmin({ rpc: { mc_notification_log: async () => ({ data: null, error: { code: '42501', message: 'secret' } }) } })
      const res = await setup(admin).handler(consent(request))
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ notification: 'sent' })
      expect(logged()).toContain('42501')
      expect(logged()).not.toContain('secret')
      expect(logged()).not.toContain('guardian@example.com')
    })

    it('400 guardian_check_required / not_under_14 / bad_request before any database call', async () => {
      const { handler, rpc } = setup()
      const cases: [Record<string, unknown>, string][] = [
        [{ ...request, isGuardian: false }, 'guardian_check_required'],
        [{ ...request, isGuardian: 'true' }, 'guardian_check_required'],
        [{ ...request, isGuardian: undefined }, 'guardian_check_required'],
        [{ ...request, birthYm: '2012-11' }, 'not_under_14'],
        [{ ...request, birthYm: '2027-01' }, 'bad_request'],
        [{ ...request, birthYm: '2016-5' }, 'bad_request'],
        [{ ...request, aiConsent: 'yes' }, 'bad_request'],
        [{ ...request, consentVersion: 0 }, 'bad_request'],
        [{ ...request, consentVersion: 1.5 }, 'bad_request'],
        [{ ...request, source: 'x'.repeat(21) }, 'bad_request'],
        [{ ...request, action: 'other' }, 'bad_request'],
      ]
      for (const [body, code] of cases) {
        const res = await handler(consent(body))
        expect(res.status).toBe(400)
        expect(await res.json()).toMatchObject({ code })
      }
      expect(rpc).not.toHaveBeenCalled()
    })

    it('maps the RPC exceptions: 403 age_check_required / not_member, 409 too_many_children, 400 not_under_14', async () => {
      const cases: [string, number, string][] = [
        ['age_check_required', 403, 'age_check_required'],
        ['not_member', 403, 'not_member'],
        ['too_many_children: 5', 409, 'too_many_children'],
        ['not_under_14', 400, 'not_under_14'],
        ['invalid_birth_ym', 400, 'bad_request'],
      ]
      for (const [message, status, code] of cases) {
        const admin = fakeAdmin({ rpc: { mc_child_consent_request: async () => ({ data: null, error: { code: 'P0001', message } }) } })
        const { handler, send } = setup(admin)
        const res = await handler(consent(request))
        expect(res.status).toBe(status)
        expect(await res.json()).toMatchObject({ code })
        expect(send).not.toHaveBeenCalled()
        expect(admin.calls('mc_notification_log')).toEqual([])
      }
    })

    it('500 consent_failed (retryable) for other errors; 503 consent_unavailable without the client or the function', async () => {
      for (const impl of [
        async () => ({ data: null, error: { code: '23505', message: 'secret duplicate' } }),
        async () => Promise.reject(new Error('secret')),
        async () => ({ data: {}, error: null }),
      ]) {
        const res = await setup(fakeAdmin({ rpc: { mc_child_consent_request: impl } })).handler(consent(request))
        expect(res.status).toBe(500)
        expect(await res.json()).toMatchObject({ code: 'consent_failed', retryable: true })
      }
      const missing = await setup(fakeAdmin({ rpc: { mc_child_consent_request: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) } })).handler(consent(request))
      expect(missing.status).toBe(503)
      expect(await missing.json()).toMatchObject({ code: 'consent_unavailable' })
      for (const getServiceClient of [() => null, () => { throw new Error('x') }]) {
        const res = await setup(fakeAdmin(), fakeNotifier(), { getServiceClient }).handler(consent(request))
        expect(res.status).toBe(503)
        expect(await res.json()).toMatchObject({ code: 'consent_unavailable' })
      }
      expect(logged()).not.toContain('secret')
    })
  })

  describe('resend', () => {
    it('200: new token hash via mc_child_consent_retoken, e-mail and log row', async () => {
      const { handler, calls, send } = setup()
      const res = await handler(consent({ action: 'resend', linkId: LINK }))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, linkId: LINK, notification: 'sent' })
      expect(calls('mc_child_consent_retoken')).toEqual([{ p_guardian_id: 'guardian-1', p_link_id: LINK, p_token_hash: TOKEN_HASH }])
      expect(send.mock.calls[0][0].text).toContain(`token=${TOKEN}`)
      expect(calls('mc_notification_log')[0]).toMatchObject({ p_kind: 'guardian_consent_confirm', p_link_id: LINK, p_status: 'sent' })
    })

    it('404 not_found; 400 for a missing or malformed linkId', async () => {
      const admin = fakeAdmin({ rpc: { mc_child_consent_retoken: async () => ({ data: null, error: { code: 'P0001', message: 'not_found' } }) } })
      const res = await setup(admin).handler(consent({ action: 'resend', linkId: LINK }))
      expect(res.status).toBe(404)
      expect(await res.json()).toMatchObject({ code: 'not_found' })
      expect(admin.calls('mc_notification_log')).toEqual([])
      for (const linkId of [undefined, 5, 'abc', `${LINK}x`]) {
        const r = await setup().handler(consent({ action: 'resend', linkId }))
        expect(r.status).toBe(400)
        expect(await r.json()).toMatchObject({ code: 'bad_request' })
      }
    })
  })

  describe('end', () => {
    it('200 childDeleted: ends the link, deletes the child data and auth user, then tells the guardian', async () => {
      const admin = fakeAdmin()
      const { handler, send } = setup(admin)
      const res = await handler(consent({ ...end, confirm: ` ${CHILD_END_CONFIRM_PHRASE} ` }))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, childDeleted: true })
      expect(admin.calls('mc_child_end')).toEqual([{ p_guardian_id: 'guardian-1', p_link_id: LINK, p_reason: 'withdrawn' }])
      expect(admin.calls('mc_delete_account_data')).toEqual([{ p_user_id: 'child-9', p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD, p_delete_created_rows: DELETE_CREATED_ROWS }])
      expect(admin.order).toEqual(['mc_child_end', 'age', 'mc_delete_account_data', 'deleteUser:child-9', 'mc_notification_log'])
      expect(send.mock.calls[0][0].to).toBe('guardian@example.com')
      expect(admin.calls('mc_notification_log')[0]).toMatchObject({ p_kind: 'guardian_consent_withdrawn', p_user_id: 'guardian-1', p_link_id: LINK, p_status: 'sent', p_template_version: 1 })
    })

    it('200 childDeleted false when no child had claimed the code', async () => {
      const admin = fakeAdmin({ rpc: { mc_child_end: async () => ({ data: { child_user_id: null }, error: null }) } })
      const res = await setup(admin).handler(consent(end))
      expect(await res.json()).toEqual({ ok: true, childDeleted: false })
      expect(admin.deleteUser).not.toHaveBeenCalled()
      expect(admin.calls('mc_delete_account_data')).toEqual([])
    })

    it('never deletes an account confirmed as 14+', async () => {
      const admin = fakeAdmin({ age: { 'child-9': true } })
      const res = await setup(admin).handler(consent(end))
      expect(await res.json()).toEqual({ ok: true, childDeleted: false })
      expect(admin.deleteUser).not.toHaveBeenCalled()
      expect(admin.calls('mc_delete_account_data')).toEqual([])
    })

    it('a failed withdrawal notice does not change the answer', async () => {
      const { handler, calls } = setup(fakeAdmin(), fakeNotifier({ status: 'failed', provider: 'resend', errorCode: 'timeout' }))
      const res = await handler(consent(end))
      expect(await res.json()).toEqual({ ok: true, childDeleted: true })
      expect(calls('mc_notification_log')[0]).toMatchObject({ p_kind: 'guardian_consent_withdrawn', p_status: 'failed', p_error_code: 'timeout' })
    })

    it('500 consent_failed when deleting the child fails or the age lookup fails; no notice then', async () => {
      for (const admin of [
        fakeAdmin({ deleteUser: async () => ({ error: { code: 'x', message: 'secret' } }) }),
        fakeAdmin({ rpc: { mc_delete_account_data: async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }) } }),
        fakeAdmin({ age: { 'child-9': 'error' } }),
      ]) {
        const { handler, send } = setup(admin)
        const res = await handler(consent(end))
        expect(res.status).toBe(500)
        expect(await res.json()).toMatchObject({ code: 'consent_failed', retryable: true })
        expect(send).not.toHaveBeenCalled()
      }
      expect(logged()).not.toContain('secret')
    })

    it('400 confirm_mismatch; 404 not_found', async () => {
      const { handler, rpc } = setup()
      for (const confirm of [undefined, '계정 삭제', '자녀계정삭제']) {
        const res = await handler(consent({ ...end, confirm }))
        expect(res.status).toBe(400)
        expect(await res.json()).toMatchObject({ code: 'confirm_mismatch' })
      }
      expect(rpc).not.toHaveBeenCalled()
      const admin = fakeAdmin({ rpc: { mc_child_end: async () => ({ data: null, error: { code: 'P0001', message: 'not_found' } }) } })
      const res = await setup(admin).handler(consent(end))
      expect(res.status).toBe(404)
      expect(await res.json()).toMatchObject({ code: 'not_found' })
      expect(admin.deleteUser).not.toHaveBeenCalled()
    })
  })

  it('405 / 401 / 503 auth_unavailable / 400 bad body / 429', async () => {
    const { handler, rpc } = setup()
    expect((await handler(consent(request, 'guardian', 'GET'))).status).toBe(405)
    for (const token of [null, 'bogus']) {
      const res = await handler(consent(request, token))
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'unauthorized' })
    }
    const down = setup(fakeAdmin(), fakeNotifier(), { verifyUser: async () => Promise.reject(new Error('down')) })
    const r503 = await down.handler(consent(request))
    expect(r503.status).toBe(503)
    expect(await r503.json()).toMatchObject({ code: 'auth_unavailable' })
    for (const body of ['{bad', '[]', {}]) {
      const res = await handler(consent(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'bad_request' })
    }
    expect(rpc).not.toHaveBeenCalled()

    const limited = setup()
    for (let i = 0; i < 10; i++) expect((await limited.handler(consent(request))).status).toBe(200)
    const r429 = await limited.handler(consent(request))
    expect(r429.status).toBe(429)
    expect(await r429.json()).toMatchObject({ code: 'rate_limited' })
  })
})

// ---------------------------------------------------------------------------
// POST /api/child-consent-confirm
// ---------------------------------------------------------------------------

describe('child-consent-confirm', () => {
  const setup = (admin = fakeAdmin(), notify = fakeNotifier(), over: Partial<Parameters<typeof createConsentConfirmHandler>[0]> = {}) => ({
    handler: createConsentConfirmHandler({
      getServiceClient: () => admin.client,
      rateLimiter: createRateLimiter(10, 600_000),
      notifier: notify.notifier,
      appBaseUrl: 'https://mnck.vercel.app',
      ...over,
    }),
    ...admin,
    send: notify.send,
  })
  const confirm = (body: unknown, ip = '1.1.1.1', method = 'POST') => post('child-consent-confirm', body, { ip, method })
  const answer = (data: unknown) => ({ mc_child_consent_confirm: async () => ({ data, error: null }) })

  it('200 first confirmation: only the hash reaches the RPC; the guardian gets the done notice; one log row', async () => {
    const { handler, calls, send, getUserById, rpc } = setup()
    const res = await handler(confirm({ token: ` ${TOKEN} ` }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, already: false })
    expect(calls('mc_child_consent_confirm')).toEqual([{ p_token_hash: TOKEN_HASH }])
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(TOKEN)
    expect(getUserById).toHaveBeenCalledWith('guardian-1')
    expect(send.mock.calls[0][0].to).toBe('guardian@example.com')
    expect(send.mock.calls[0][0].text).toContain('초대 코드')
    expect(calls('mc_notification_log')).toEqual([
        {
          p_kind: 'guardian_consent_done',
          p_user_id: 'guardian-1',
          p_link_id: LINK,
          p_to_masked: 'gu***@example.com',
          p_provider: 'resend',
          p_status: 'sent',
          p_error_code: null,
          p_template_version: 1,
        },
    ])
  })

  it('200 already: no second notice', async () => {
    const { handler, send, calls } = setup(fakeAdmin({ rpc: answer({ ok: true, link_id: LINK, guardian_id: 'guardian-1', already: true }) }))
    const res = await handler(confirm({ token: TOKEN }))
    expect(await res.json()).toEqual({ ok: true, already: true })
    expect(send).not.toHaveBeenCalled()
    expect(calls('mc_notification_log')).toEqual([])
  })

  it('the done notice is best effort: send failures and guardian lookup failures still answer 200', async () => {
    const failed = setup(fakeAdmin(), fakeNotifier({ status: 'failed', provider: 'resend', errorCode: 'http_500' }))
    expect(await (await failed.handler(confirm({ token: TOKEN }))).json()).toEqual({ ok: true, already: false })
    expect(failed.calls('mc_notification_log')[0]).toMatchObject({ p_status: 'failed', p_error_code: 'http_500' })

    const pending = setup(fakeAdmin(), fakeNotifier({ status: 'pending', provider: 'none' }))
    expect((await pending.handler(confirm({ token: TOKEN }))).status).toBe(200)
    expect(pending.calls('mc_notification_log')[0]).toMatchObject({ p_status: 'pending', p_provider: 'none' })

    const noUser = setup(fakeAdmin({ emails: { 'guardian-1': 'error' } }))
    expect((await noUser.handler(confirm({ token: TOKEN }))).status).toBe(200)
    expect(noUser.send).not.toHaveBeenCalled()
    expect(noUser.calls('mc_notification_log')[0]).toMatchObject({ p_status: 'failed', p_error_code: 'no_email' })
    expect(logged()).not.toContain('secret')
  })

  it('400 invalid_token / 410 expired_token', async () => {
    const invalid = await setup(fakeAdmin({ rpc: answer({ ok: false, code: 'invalid_token' }) })).handler(confirm({ token: TOKEN }))
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ code: 'invalid_token' })
    const expired = await setup(fakeAdmin({ rpc: answer({ ok: false, code: 'expired_token' }) })).handler(confirm({ token: TOKEN }))
    expect(expired.status).toBe(410)
    expect(await expired.json()).toMatchObject({ code: 'expired_token' })
    // A malformed token is invalid without a database call.
    const { handler, rpc } = setup()
    for (const token of ['short', 'x'.repeat(129), 'a b'.repeat(10)]) {
      const res = await handler(confirm({ token }))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'invalid_token' })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('405 / 400 bad_request / 429 per IP', async () => {
    const { handler, rpc } = setup()
    expect((await handler(confirm({ token: TOKEN }, '1.1.1.1', 'GET'))).status).toBe(405)
    for (const body of ['{bad', {}, { token: 5 }]) {
      const res = await handler(confirm(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'bad_request' })
    }
    expect(rpc).not.toHaveBeenCalled()
    const limited = setup(fakeAdmin({ rpc: answer({ ok: false, code: 'invalid_token' }) }))
    for (let i = 0; i < 10; i++) expect((await limited.handler(confirm({ token: TOKEN }, '7.7.7.7'))).status).toBe(400)
    const r = await limited.handler(confirm({ token: TOKEN }, '7.7.7.7'))
    expect(r.status).toBe(429)
    expect(await r.json()).toMatchObject({ code: 'rate_limited' })
  })

  it('503 confirm_unavailable without the client or the function; 500 confirm_failed otherwise', async () => {
    const noClient = await setup(fakeAdmin(), fakeNotifier(), { getServiceClient: () => null }).handler(confirm({ token: TOKEN }))
    expect(noClient.status).toBe(503)
    expect(await noClient.json()).toMatchObject({ code: 'confirm_unavailable' })
    const missing = await setup(fakeAdmin({ rpc: { mc_child_consent_confirm: async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }) } })).handler(confirm({ token: TOKEN }))
    expect(missing.status).toBe(503)
    for (const impl of [async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }), async () => Promise.reject(new Error('secret')), async () => ({ data: 'odd', error: null })]) {
      const res = await setup(fakeAdmin({ rpc: { mc_child_consent_confirm: impl } })).handler(confirm({ token: TOKEN }))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'confirm_failed', retryable: true })
    }
    expect(logged()).not.toContain('secret')
  })
})
