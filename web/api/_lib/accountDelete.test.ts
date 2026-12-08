import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE_CONFIRM_PHRASE, DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig'
import { createAccountDeleteHandler, parseAppleInput, type AccountDeleteDeps, type AdminClient, type VerifiedUser } from './accountDelete'
import type { AppleRevokeStatus } from './appleAuth'
import { createRateLimiter } from './ocrCore'

type RpcFake = () => Promise<{ data: unknown; error: unknown }>

/** over.rpc answers mc_delete_account_data; over.openChildren answers mc_guardian_open_children (default 0). */
function fakeAdmin(over: { rpc?: RpcFake; openChildren?: RpcFake; deleteUser?: () => Promise<{ error: unknown }> } = {}) {
  const order: string[] = []
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    void args
    if (fn === 'mc_guardian_open_children') {
      order.push('openChildren')
      return over.openChildren ? over.openChildren() : { data: 0, error: null }
    }
    order.push('rpc')
    return over.rpc ? over.rpc() : { data: { household_id: 'h1', household_deleted: true, members_remaining: 0, owner_transferred_to: null, rows_deleted: 12 }, error: null }
  })
  const deleteUser = vi.fn(async (id: string) => {
    void id
    order.push('deleteUser')
    return over.deleteUser ? over.deleteUser() : { error: null }
  })
  const client: AdminClient = { rpc, auth: { admin: { deleteUser } } }
  return { client, rpc, deleteUser, order }
}

const users: Record<string, VerifiedUser> = {
  email: { id: 'user-email', providers: ['email'] },
  apple: { id: 'user-apple', providers: ['apple'] },
}

function setup(over: Partial<AccountDeleteDeps> = {}, admin = fakeAdmin()) {
  const revokeApple = vi.fn(async (): Promise<AppleRevokeStatus> => 'revoked')
  const deps: AccountDeleteDeps = {
    verifyUser: async (token) => users[token] ?? null,
    getServiceClient: () => admin.client,
    revokeApple,
    rateLimiter: createRateLimiter(5, 600_000),
    ...over,
  }
  return { handler: createAccountDeleteHandler(deps), revokeApple: (over.revokeApple as typeof revokeApple) ?? revokeApple, ...admin }
}

const post = (body: unknown, token: string | null = 'email', method = 'POST') =>
  new Request('https://x.test/api/account-delete', {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })

const ok = { confirm: DELETE_CONFIRM_PHRASE }

describe('accountConfig', () => {
  it('keeps the household for the remaining family and only removes the leaver', () => {
    expect(OWNER_DELETES_HOUSEHOLD).toBe(false)
    expect(DELETE_CREATED_ROWS).toBe(false)
    expect(DELETE_CONFIRM_PHRASE).toBe('계정 삭제')
  })
})

describe('parseAppleInput', () => {
  it('accepts the ios / web shapes and null; rejects anything else', () => {
    expect(parseAppleInput(undefined)).toBeNull()
    expect(parseAppleInput(null)).toBeNull()
    expect(parseAppleInput({ client: 'ios', authorizationCode: 'c' })).toEqual({ client: 'ios', authorizationCode: 'c' })
    expect(parseAppleInput({ client: 'web', refreshToken: 'r', extra: 1 })).toEqual({ client: 'web', refreshToken: 'r' })
    for (const bad of ['x', [], {}, { client: 'ios' }, { client: 'ios', refreshToken: 'r' }, { client: 'web', refreshToken: '' }, { client: 'android', refreshToken: 'r' }, { client: 'ios', authorizationCode: 'a'.repeat(4097) }, { client: 'web', refreshToken: 5 }]) {
      expect(parseAppleInput(bad)).toBeUndefined()
    }
    expect(parseAppleInput({ client: 'ios', authorizationCode: 'a'.repeat(4096) })).not.toBeUndefined()
  })
})

describe('createAccountDeleteHandler', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  it('200: runs the data RPC with the config constants, then deletes the auth user', async () => {
    const { handler, rpc, deleteUser, order, revokeApple } = setup()
    const res = await handler(post(ok))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, householdDeleted: true, appleRevoke: 'not_applicable' })
    expect(rpc).toHaveBeenCalledWith('mc_delete_account_data', {
      p_user_id: 'user-email',
      p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD,
      p_delete_created_rows: DELETE_CREATED_ROWS,
    })
    expect(rpc).toHaveBeenCalledWith('mc_guardian_open_children', { p_user_id: 'user-email' })
    expect(deleteUser).toHaveBeenCalledWith('user-email')
    expect(order).toEqual(['openChildren', 'rpc', 'deleteUser'])
    expect(revokeApple).not.toHaveBeenCalled()
  })

  it('confirm phrase is trimmed; householdDeleted false when the household is kept', async () => {
    const admin = fakeAdmin({ rpc: async () => ({ data: { household_deleted: false, members_remaining: 2 }, error: null }) })
    const { handler } = setup({}, admin)
    const res = await handler(post({ confirm: `  ${DELETE_CONFIRM_PHRASE}\n` }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, householdDeleted: false, appleRevoke: 'not_applicable' })
  })

  it('405 for other methods', async () => {
    const { handler, rpc } = setup()
    const res = await handler(post(ok, 'email', 'GET'))
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('401 unauthorized without a bearer token or with an invalid one', async () => {
    const { handler, rpc } = setup()
    for (const token of [null, 'bogus']) {
      const res = await handler(post(ok, token))
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'unauthorized' })
    }
    const malformed = new Request('https://x.test/api/account-delete', { method: 'POST', headers: { Authorization: 'Basic abc' }, body: '{}' })
    expect((await handler(malformed)).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('503 auth_unavailable when the token check itself fails', async () => {
    const { handler } = setup({ verifyUser: async () => Promise.reject(new Error('down')) })
    const res = await handler(post(ok))
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'auth_unavailable' })
  })

  it('400 bad_request for invalid JSON or a non-object body', async () => {
    const { handler, rpc } = setup()
    for (const body of ['{not json', '[1]', 'null']) {
      const res = await handler(post(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: '요청 형식이 올바르지 않아요.', code: 'bad_request' })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('400 confirm_mismatch when the phrase is missing or wrong', async () => {
    const { handler, rpc } = setup()
    for (const body of [{}, { confirm: '계정삭제' }, { confirm: 'delete' }, { confirm: 1 }]) {
      const res = await handler(post(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: '확인 문구가 맞지 않아요.', code: 'confirm_mismatch' })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('429 rate_limited after 5 requests in 10 minutes per user', async () => {
    const admin = fakeAdmin({ rpc: async () => ({ data: null, error: { code: '57014', message: 'db detail' } }) })
    const { handler } = setup({}, admin)
    for (let i = 0; i < 5; i++) expect((await handler(post(ok))).status).toBe(500)
    const res = await handler(post(ok))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: '잠시 후 다시 시도해 주세요.', code: 'rate_limited' })
    // Another user is not affected.
    expect((await handler(post(ok, 'apple'))).status).toBe(500)
  })

  it('503 delete_unavailable without the service client', async () => {
    for (const getServiceClient of [
      () => null,
      () => {
        throw new Error('bad url')
      },
    ]) {
      const { handler, revokeApple } = setup({ getServiceClient })
      const res = await handler(post({ ...ok, apple: { client: 'ios', authorizationCode: 'c' } }, 'apple'))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'delete_unavailable' })
      expect(revokeApple).not.toHaveBeenCalled()
    }
  })

  it('400 bad_request for a malformed apple field (nothing deleted)', async () => {
    const { handler, rpc, revokeApple } = setup()
    const res = await handler(post({ ...ok, apple: { client: 'ios', authorizationCode: 'x'.repeat(5000) } }, 'apple'))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'bad_request' })
    expect(rpc).not.toHaveBeenCalled()
    expect(revokeApple).not.toHaveBeenCalled()
  })

  it('revokes Apple only for Apple users, before deleting', async () => {
    const order: string[] = []
    const admin = fakeAdmin()
    const revokeApple = vi.fn(async (): Promise<AppleRevokeStatus> => {
      order.push('revoke')
      return 'revoked'
    })
    const { handler, rpc } = setup({ revokeApple }, admin)
    const apple = { client: 'ios', authorizationCode: 'code-1' }
    const res = await handler(post({ ...ok, apple }, 'apple'))
    expect(await res.json()).toEqual({ ok: true, householdDeleted: true, appleRevoke: 'revoked' })
    expect(revokeApple).toHaveBeenCalledWith(apple)
    expect(rpc).toHaveBeenCalledWith('mc_delete_account_data', expect.objectContaining({ p_user_id: 'user-apple' }))
    expect(admin.order[0]).toBe('openChildren')
    expect([...order, ...admin.order.slice(1)]).toEqual(['revoke', 'rpc', 'deleteUser'])

    // An email user sending an apple field: no revoke.
    revokeApple.mockClear()
    const res2 = await handler(post({ ...ok, apple: { client: 'web', refreshToken: 'r' } }, 'email'))
    expect(await res2.json()).toMatchObject({ ok: true, appleRevoke: 'not_applicable' })
    expect(revokeApple).not.toHaveBeenCalled()

    // An Apple user without an apple field: nothing to revoke.
    const res3 = await handler(post(ok, 'apple'))
    expect(await res3.json()).toMatchObject({ ok: true, appleRevoke: 'not_applicable' })
    expect(revokeApple).not.toHaveBeenCalled()
  })

  it('a failed / skipped / throwing Apple revoke does not block deletion', async () => {
    for (const revokeApple of [async () => 'failed' as const, async () => 'skipped' as const, async (): Promise<AppleRevokeStatus> => Promise.reject(new Error('x'))]) {
      const admin = fakeAdmin()
      const { handler } = setup({ revokeApple }, admin)
      const res = await handler(post({ ...ok, apple: { client: 'web', refreshToken: 'r' } }, 'apple'))
      expect(res.status).toBe(200)
      const body = (await res.json()) as { appleRevoke: string }
      expect(['failed', 'skipped']).toContain(body.appleRevoke)
      expect(admin.deleteUser).toHaveBeenCalledTimes(1)
    }
  })

  it('500 delete_failed (retryable) when the RPC fails or throws; the auth user is not deleted; only codes are logged', async () => {
    for (const rpc of [async () => ({ data: null, error: { code: 'P0001', message: 'secret db detail' } }), async () => Promise.reject(new Error('secret network detail'))]) {
      const admin = fakeAdmin({ rpc })
      const { handler } = setup({}, admin)
      const res = await handler(post(ok))
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: '계정을 삭제하지 못했어요. 다시 시도해 주세요.', code: 'delete_failed', retryable: true })
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).toContain('P0001')
    expect(logged).not.toContain('secret')
  })

  it('500 delete_failed when deleteUser fails or throws (after the RPC ran)', async () => {
    for (const deleteUser of [async () => ({ error: { code: 'unexpected_failure', message: 'secret' } }), async () => Promise.reject(new Error('secret'))]) {
      const admin = fakeAdmin({ deleteUser })
      const { handler } = setup({}, admin)
      const res = await handler(post(ok))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'delete_failed', retryable: true })
      expect(admin.order).toEqual(['openChildren', 'rpc', 'deleteUser'])
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret')
  })

  it('409 guardian_has_children when the user still has open child links; nothing is revoked or deleted', async () => {
    for (const data of [1, 3, '2']) {
      const admin = fakeAdmin({ openChildren: async () => ({ data, error: null }) })
      const { handler, revokeApple } = setup({}, admin)
      const res = await handler(post({ ...ok, apple: { client: 'ios', authorizationCode: 'c' } }, 'apple'))
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: '자녀 계정을 먼저 정리해 주세요.', code: 'guardian_has_children' })
      expect(admin.order).toEqual(['openChildren'])
      expect(revokeApple).not.toHaveBeenCalled()
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
  })

  it('open children check: 0 / "0" goes on; PGRST202 (0005 not applied) goes on; other errors, throws and odd shapes → 500', async () => {
    for (const openChildren of [async () => ({ data: 0, error: null }), async () => ({ data: '0', error: null }), async () => ({ data: null, error: { code: 'PGRST202', message: 'x' } })]) {
      const admin = fakeAdmin({ openChildren })
      const res = await setup({}, admin).handler(post(ok))
      expect(res.status).toBe(200)
      expect(admin.deleteUser).toHaveBeenCalledTimes(1)
    }
    for (const openChildren of [
      async () => ({ data: null, error: { code: '42501', message: 'secret db detail' } }),
      async () => Promise.reject(new Error('secret')),
      async () => ({ data: { count: 1 }, error: null }),
      async () => ({ data: null, error: null }),
    ]) {
      const admin = fakeAdmin({ openChildren })
      const res = await setup({}, admin).handler(post(ok))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'delete_failed', retryable: true })
      expect(admin.order).toEqual(['openChildren'])
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret')
  })

  it('responses are JSON and not cached', async () => {
    const { handler } = setup()
    const res = await handler(post(ok))
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
