import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as cronEntry } from '../cron/purge-suspended'
import { DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig'
import {
  createPurgeSuspendedHandler,
  PURGE_BATCH_LIMIT,
  PURGE_CANDIDATE_LIMIT,
  purgeSuspendedAccount,
  secretMatches,
  shuffled,
  type PurgeAdminClient,
} from './suspendPurge'

type Rpc = { data: unknown; error: unknown }
type PurgeBody = { ok: boolean; due: number; purged: number; skipped: number; failed: number }

interface FakeOptions {
  due?: () => Promise<Rpc>
  /** mc_suspended_purge answer per user id (default purged:true). */
  purge?: Record<string, () => Promise<Rpc>>
  /** deleteUser answer per user id (default ok). */
  deleteUser?: Record<string, () => Promise<{ error: unknown }>>
  /** Called before each mc_suspended_purge (lets a test move the clock). */
  onPurge?: (id: string) => void
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `user-${i + 1}`)

/** Random source that makes the Fisher–Yates shuffle keep the order (j = i every step). */
const keepOrder = () => 1 - Number.EPSILON
/** Deterministic PRNG (mulberry32) for the varying-order tests. */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fakeAdmin(opts: FakeOptions = {}) {
  const order: string[] = []
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>): Promise<Rpc> => {
    if (fn === 'mc_suspended_due') {
      order.push(fn)
      return opts.due ? opts.due() : { data: { user_ids: ['user-1', 'user-2'] }, error: null }
    }
    if (fn === 'mc_suspended_purge') {
      const id = args.p_user_id as string
      order.push(`purge:${id}`)
      opts.onPurge?.(id)
      const impl = opts.purge?.[id]
      return impl ? impl() : { data: { purged: true, reason: null }, error: null }
    }
    throw new Error(`unexpected rpc ${fn}`)
  })
  const deleteUser = vi.fn(async (id: string) => {
    order.push(`deleteUser:${id}`)
    const impl = opts.deleteUser?.[id]
    return impl ? impl() : { error: null }
  })
  const client: PurgeAdminClient = { rpc, auth: { admin: { deleteUser } } }
  return { client, rpc, deleteUser, order }
}

const SECRET = 's'.repeat(32)

const get = (opts: { auth?: string | null; method?: string } = {}) => {
  const headers: Record<string, string> = {}
  const auth = opts.auth === undefined ? `Bearer ${SECRET}` : opts.auth
  if (auth) headers.Authorization = auth
  return new Request('https://x.test/api/cron/purge-suspended', { method: opts.method ?? 'GET', headers })
}

let warn: ReturnType<typeof vi.spyOn>
let info: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  info = vi.spyOn(console, 'info').mockImplementation(() => {})
})
afterEach(() => {
  warn.mockRestore()
  info.mockRestore()
})

const logged = () => JSON.stringify([...warn.mock.calls, ...info.mock.calls])

// ---------------------------------------------------------------------------
// purgeSuspendedAccount
// ---------------------------------------------------------------------------

describe('purgeSuspendedAccount', () => {
  it('purged → deleteUser → deleted (policy constants passed)', async () => {
    const admin = fakeAdmin()
    expect(await purgeSuspendedAccount(admin.client, 'user-1', 't')).toEqual({ status: 'deleted' })
    expect(admin.rpc).toHaveBeenCalledWith('mc_suspended_purge', {
      p_user_id: 'user-1',
      p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD,
      p_delete_created_rows: DELETE_CREATED_ROWS,
    })
    expect(admin.order).toEqual(['purge:user-1', 'deleteUser:user-1'])
  })

  it('purged:false → kept with the reason, no deleteUser', async () => {
    for (const [reason, expected] of [['adult', 'adult'], ['child', 'child'], ['not_due', 'not_due'], ['Bad Reason!', 'unknown'], [null, 'unknown']] as const) {
      const admin = fakeAdmin({ purge: { 'user-1': async () => ({ data: { purged: false, reason }, error: null }) } })
      expect(await purgeSuspendedAccount(admin.client, 'user-1', 't')).toEqual({ status: 'kept', reason: expected })
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
  })

  it('deleteUser fails once then succeeds → deleted (retried right away)', async () => {
    let n = 0
    const admin = fakeAdmin({
      deleteUser: { 'user-1': async () => (++n === 1 ? { error: { code: 'unexpected_failure', message: 'secret' } } : { error: null }) },
    })
    expect(await purgeSuspendedAccount(admin.client, 'user-1', 't')).toEqual({ status: 'deleted' })
    expect(admin.deleteUser).toHaveBeenCalledTimes(2)
    expect(logged()).not.toContain('secret')
  })

  it('missing function → unavailable; error / throw / odd shape / deleteUser failure → failed', async () => {
    const missing = fakeAdmin({ purge: { 'user-1': async () => ({ data: null, error: { code: 'PGRST202', message: 'secret' } }) } })
    expect(await purgeSuspendedAccount(missing.client, 'user-1', 't')).toEqual({ status: 'unavailable' })
    for (const impl of [
      async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }),
      async () => Promise.reject(new Error('secret')),
      async () => ({ data: { purged: 'yes' }, error: null }),
      async () => ({ data: null, error: null }),
    ]) {
      const admin = fakeAdmin({ purge: { 'user-1': impl } })
      expect(await purgeSuspendedAccount(admin.client, 'user-1', 't')).toEqual({ status: 'failed' })
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
    for (const impl of [async () => ({ error: { code: 'unexpected_failure', message: 'secret' } }), async () => Promise.reject(new Error('secret'))]) {
      const admin = fakeAdmin({ deleteUser: { 'user-1': impl } })
      expect(await purgeSuspendedAccount(admin.client, 'user-1', 't')).toEqual({ status: 'failed' })
      expect(admin.deleteUser).toHaveBeenCalledTimes(2)
    }
    expect(logged()).not.toContain('secret')
    expect(logged()).not.toContain('user-1')
  })
})

// ---------------------------------------------------------------------------
// GET /api/cron/purge-suspended
// ---------------------------------------------------------------------------

describe('cron purge-suspended', () => {
  const setup = (admin = fakeAdmin(), over: Partial<Parameters<typeof createPurgeSuspendedHandler>[0]> = {}) => ({
    // keepOrder by default so the order assertions below see the SQL order; shuffle tests override it.
    handler: createPurgeSuspendedHandler({ getServiceClient: () => admin.client, cronSecret: () => SECRET, random: keepOrder, ...over }),
    ...admin,
  })

  it('secretMatches: equal strings only (different length is a mismatch, not a throw)', () => {
    expect(secretMatches(SECRET, SECRET)).toBe(true)
    expect(secretMatches(`${SECRET}x`, SECRET)).toBe(false)
    expect(secretMatches('t'.repeat(32), SECRET)).toBe(false)
    expect(secretMatches('', SECRET)).toBe(false)
    expect(secretMatches(null, SECRET)).toBe(false)
  })

  it('503 cron_unconfigured when CRON_SECRET is missing or shorter than 16 characters (no database call)', async () => {
    for (const secret of [undefined, '', '   ', 'a'.repeat(15), ` ${'a'.repeat(15)} `]) {
      const { handler, rpc } = setup(fakeAdmin(), { cronSecret: () => secret })
      const res = await handler(get({ auth: `Bearer ${secret ?? ''}` }))
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'cron_unconfigured' })
      expect(rpc).not.toHaveBeenCalled()
    }
    // Exactly 16 is enough.
    const ok = setup(fakeAdmin(), { cronSecret: () => 'a'.repeat(16) })
    expect((await ok.handler(get({ auth: `Bearer ${'a'.repeat(16)}` }))).status).toBe(200)
  })

  it('401 unauthorized when the bearer token is missing or wrong (no database call)', async () => {
    const { handler, rpc } = setup()
    for (const auth of [null, 'Bearer', `Bearer ${SECRET}x`, `Bearer ${'t'.repeat(32)}`, `Basic ${SECRET}`, SECRET]) {
      const res = await handler(get({ auth }))
      expect(res.status).toBe(401)
      expect(await res.json()).toMatchObject({ code: 'unauthorized' })
    }
    expect(rpc).not.toHaveBeenCalled()
    expect(logged()).not.toContain(SECRET)
  })

  it('405 for other methods', async () => {
    const { handler, rpc } = setup()
    const res = await handler(get({ method: 'POST' }))
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('503 purge_unavailable without a service client or when 0007 is missing; 500 purge_failed on other errors', async () => {
    for (const getServiceClient of [() => null, () => { throw new Error('bad url') }]) {
      const res = await setup(fakeAdmin(), { getServiceClient }).handler(get())
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'purge_unavailable' })
    }
    const missing = setup(fakeAdmin({ due: async () => ({ data: null, error: { code: 'PGRST202', message: 'secret' } }) }))
    const r1 = await missing.handler(get())
    expect(r1.status).toBe(503)
    expect(await r1.json()).toMatchObject({ code: 'purge_unavailable' })
    expect(missing.deleteUser).not.toHaveBeenCalled()

    for (const due of [
      async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }),
      async () => Promise.reject(new Error('secret')),
      async () => ({ data: { user_ids: 'nope' }, error: null }),
      async () => ({ data: null, error: null }),
    ]) {
      const admin = fakeAdmin({ due })
      const res = await setup(admin).handler(get())
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ code: 'purge_failed' })
      expect(admin.deleteUser).not.toHaveBeenCalled()
    }
    expect(logged()).not.toContain('secret')
  })

  it('200: each due user is purged then deleted; counts only, no ids in the body or logs', async () => {
    const admin = fakeAdmin()
    const res = await setup(admin).handler(get())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, due: 2, purged: 2, skipped: 0, failed: 0 })
    expect(admin.rpc).toHaveBeenCalledWith('mc_suspended_due', { p_limit: PURGE_CANDIDATE_LIMIT })
    expect(admin.order).toEqual(['mc_suspended_due', 'purge:user-1', 'deleteUser:user-1', 'purge:user-2', 'deleteUser:user-2'])
    expect(logged()).not.toContain('user-')
  })

  it('200 with nothing due', async () => {
    const admin = fakeAdmin({ due: async () => ({ data: { user_ids: [] }, error: null }) })
    const res = await setup(admin).handler(get())
    expect(await res.json()).toEqual({ ok: true, due: 0, purged: 0, skipped: 0, failed: 0 })
    expect(admin.deleteUser).not.toHaveBeenCalled()
  })

  it('kept users are skipped; purge errors and deleteUser failures count as failed and the loop goes on', async () => {
    const admin = fakeAdmin({
      due: async () => ({ data: { user_ids: ids(5) }, error: null }),
      purge: {
        'user-2': async () => ({ data: { purged: false, reason: 'adult' }, error: null }),
        'user-3': async () => ({ data: null, error: { code: 'P0001', message: 'secret' } }),
      },
      deleteUser: { 'user-4': async () => ({ error: { code: 'unexpected_failure', message: 'secret' } }) },
    })
    const res = await setup(admin).handler(get())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, due: 5, purged: 2, skipped: 1, failed: 2 })
    // deleteUser is retried once right away before counting as failed.
    expect(admin.deleteUser.mock.calls.map((c) => c[0])).toEqual(['user-1', 'user-4', 'user-4', 'user-5'])
    expect(logged()).not.toContain('secret')
    expect(logged()).not.toContain('user-')
  })

  it('asks mc_suspended_due for 200 candidates (overridable with candidateLimit)', async () => {
    expect(PURGE_CANDIDATE_LIMIT).toBe(200)
    expect(PURGE_BATCH_LIMIT).toBe(20)
    const a = setup()
    await a.handler(get())
    expect(a.rpc).toHaveBeenCalledWith('mc_suspended_due', { p_limit: 200 })
    const b = setup(fakeAdmin(), { candidateLimit: 50 })
    await b.handler(get())
    expect(b.rpc).toHaveBeenCalledWith('mc_suspended_due', { p_limit: 50 })
  })

  it('handles at most 20 users per run out of 25 candidates; the rest count as skipped', async () => {
    const admin = fakeAdmin({ due: async () => ({ data: { user_ids: [...ids(25), 7, null] }, error: null }) })
    const res = await setup(admin, { random: seeded(1) }).handler(get())
    const body = (await res.json()) as PurgeBody
    expect(body).toEqual({ ok: true, due: 25, purged: 20, skipped: 5, failed: 0 })
    expect(body.purged + body.skipped + body.failed).toBe(body.due)
    expect(admin.rpc.mock.calls.filter((c) => c[0] === 'mc_suspended_purge')).toHaveLength(20)
    expect(admin.deleteUser).toHaveBeenCalledTimes(20)
    // Each attempted user is a distinct candidate.
    const attempted = admin.deleteUser.mock.calls.map((c) => c[0])
    expect(new Set(attempted).size).toBe(20)
    expect(attempted.every((id) => ids(25).includes(id))).toBe(true)
    expect(logged()).not.toContain('user-')
  })

  it('keeps at most candidateLimit candidates even if the database returns more', async () => {
    const admin = fakeAdmin({ due: async () => ({ data: { user_ids: ids(250) }, error: null }) })
    const res = await setup(admin).handler(get())
    expect(await res.json()).toEqual({ ok: true, due: 200, purged: 20, skipped: 180, failed: 0 })
    const small = fakeAdmin({ due: async () => ({ data: { user_ids: ids(30) }, error: null }) })
    const r2 = await setup(small, { candidateLimit: 10, batchLimit: 4 }).handler(get())
    expect(await r2.json()).toEqual({ ok: true, due: 10, purged: 4, skipped: 6, failed: 0 })
    expect(small.deleteUser.mock.calls.map((c) => c[0])).toEqual(['user-1', 'user-2', 'user-3', 'user-4'])
  })

  it('works with the default (crypto) random source', async () => {
    const admin = fakeAdmin({ due: async () => ({ data: { user_ids: ids(25) }, error: null }) })
    const handler = createPurgeSuspendedHandler({ getServiceClient: () => admin.client, cronSecret: () => SECRET })
    const body = (await (await handler(get())).json()) as PurgeBody
    expect(body).toEqual({ ok: true, due: 25, purged: 20, skipped: 5, failed: 0 })
    expect(new Set(admin.deleteUser.mock.calls.map((c) => c[0])).size).toBe(20)
  })

  it('regression: users that always fail at the head of the due order do not starve the rest', async () => {
    // user-1..20 come first in SQL order and always fail (their rows stay, so they are due every run);
    // user-21..25 would succeed. Purged users leave the due list.
    const failing = Object.fromEntries(ids(20).map((id) => [id, async () => ({ data: null, error: { code: 'P0001', message: 'secret' } })]))
    const run = async (remaining: string[], random: () => number) => {
      const admin = fakeAdmin({ due: async () => ({ data: { user_ids: [...remaining] }, error: null }), purge: failing })
      const body = (await (await setup(admin, { random }).handler(get())).json()) as PurgeBody
      expect(body.purged + body.skipped + body.failed).toBe(body.due)
      const deleted = admin.deleteUser.mock.calls.map((c) => c[0])
      return { body, remaining: remaining.filter((id) => !deleted.includes(id)) }
    }

    // Old behaviour (SQL order, first 20 only): the later users are never reached.
    let state = ids(25)
    for (let i = 0; i < 3; i++) {
      const r = await run(state, keepOrder)
      expect(r.body).toEqual({ ok: true, due: 25, purged: 0, skipped: 5, failed: 20 })
      state = r.remaining
    }
    expect(state).toEqual(ids(25))

    // A single shuffled run (random = 0 moves the tail to the front) already reaches later users.
    const once = await run(ids(25), () => 0)
    expect(once.body.purged).toBeGreaterThan(0)

    // A few runs with a deterministic but varying random source purge every later user.
    const random = seeded(42)
    state = ids(25)
    for (let i = 0; i < 10 && state.length > 20; i++) state = (await run(state, random)).remaining
    expect(state).toEqual(ids(20))
    expect(logged()).not.toContain('user-')
    expect(logged()).not.toContain('secret')
  })

  it('shuffled: a permutation; keeps order with keepOrder; never throws on odd random values', () => {
    const items = ids(10)
    const out = shuffled(items, seeded(7))
    expect([...out].sort()).toEqual([...items].sort())
    expect(items).toEqual(ids(10))
    expect(shuffled(items, keepOrder)).toEqual(items)
    for (const odd of [() => 1, () => -1, () => NaN, () => Infinity]) {
      expect([...shuffled(items, odd)].sort()).toEqual([...items].sort())
    }
    expect(shuffled([], seeded(1))).toEqual([])
  })

  it('stops starting new users after 45 s; the rest count as skipped', async () => {
    let clock = 1_000_000
    // Each purge takes 20 s: users 1–3 start at 0 / 20 / 40 s, user 4 would start at 60 s.
    const admin = fakeAdmin({ due: async () => ({ data: { user_ids: ids(5) }, error: null }), onPurge: () => { clock += 20_000 } })
    const res = await setup(admin, { now: () => clock }).handler(get())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, due: 5, purged: 3, skipped: 2, failed: 0 })
    expect(admin.deleteUser.mock.calls.map((c) => c[0])).toEqual(['user-1', 'user-2', 'user-3'])
    expect(logged()).toContain('time budget')
  })
})

// Smoke test of the deployed entry point: it loads and answers the paths that need no network.
describe('api/cron/purge-suspended entry', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('503 cron_unconfigured without CRON_SECRET, 401 with a wrong token', async () => {
    vi.stubEnv('CRON_SECRET', '')
    const r1 = await cronEntry(get())
    expect(r1.status).toBe(503)
    expect(await r1.json()).toMatchObject({ code: 'cron_unconfigured' })
    vi.stubEnv('CRON_SECRET', 'x'.repeat(32))
    const r2 = await cronEntry(get())
    expect(r2.status).toBe(401)
    expect((await cronEntry(get({ method: 'POST' }))).status).toBe(405)
  })
})
