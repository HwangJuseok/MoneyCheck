// 7-day age suspension: removal of accounts whose suspension ran out (docs/AGE_SUSPENSION_PLAN.md §2-2).
//   GET /api/cron/purge-suspended   Authorization: Bearer <CRON_SECRET> (Vercel Cron)
// Also used by POST /api/child-claim when mc_age_suspend answers 'expired' (childConsent.ts).
// The SQL side is supabase/migrations/0007_age_suspension.sql (service_role RPCs mc_suspended_due /
// mc_suspended_purge). Logs and responses carry only counts and short codes: never user ids, secrets or
// database messages.

import { randomInt, timingSafeEqual } from 'node:crypto'
import { DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig.js'
import { bearerToken, json } from './ocrCore.js'

/** Users handled per run, and the run stops starting new users after this long (function limit 60 s). */
export const PURGE_BATCH_LIMIT = 20
/**
 * Candidates asked from mc_suspended_due per run (its p_limit; the SQL clamps it to 1..1000). The run shuffles
 * them and handles PURGE_BATCH_LIMIT, so users that keep failing at the head of the due order (delete_after,
 * user_id) cannot block everyone behind them forever.
 */
export const PURGE_CANDIDATE_LIMIT = 200
export const PURGE_TIME_BUDGET_MS = 45_000
/** CRON_SECRET shorter than this counts as not configured. */
export const CRON_SECRET_MIN_LENGTH = 16

type RpcResult = PromiseLike<{ data: unknown; error: unknown }>

/** The part of the service-role Supabase client this module needs (ChildAdminClient fits it too). */
export interface PurgeAdminClient {
  rpc(fn: string, args: Record<string, unknown>): RpcResult
  auth: { admin: { deleteUser(id: string): PromiseLike<{ error: unknown }> } }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Only the PostgREST / Postgres / auth error code, never the message (for logs). */
function codeOf(error: unknown): string {
  const code = isRecord(error) && (typeof error.code === 'string' || typeof error.code === 'number') ? String(error.code) : ''
  return /^[A-Za-z0-9_]{1,32}$/.test(code) ? code : 'unknown'
}

/** PGRST202 = the function does not exist (0007 not applied yet). */
export const isMissingFunction = (error: unknown): boolean => isRecord(error) && error.code === 'PGRST202'

// ---------------------------------------------------------------------------
// One user
// ---------------------------------------------------------------------------

export type PurgeOutcome =
  /** mc_suspended_purge removed the data and auth.admin.deleteUser succeeded. */
  | { status: 'deleted' }
  /** mc_suspended_purge answered purged:false (adult / child / not_suspended / not_due …); nothing removed. */
  | { status: 'kept'; reason: string }
  /** mc_suspended_purge does not exist (PGRST202); nothing removed. */
  | { status: 'unavailable' }
  /** An RPC error / throw / odd answer, or deleteUser failed after the data was removed (retried next run). */
  | { status: 'failed' }

/**
 * mc_suspended_purge with the account policy constants, then auth.admin.deleteUser when it purged.
 * Never throws. The suspension row stays until the auth user is gone, so a failed deleteUser is retried.
 */
export async function purgeSuspendedAccount(client: PurgeAdminClient, userId: string, tag: string): Promise<PurgeOutcome> {
  let purged: boolean
  let reason: string
  try {
    const { data, error } = await client.rpc('mc_suspended_purge', {
      p_user_id: userId,
      p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD,
      p_delete_created_rows: DELETE_CREATED_ROWS,
    })
    if (error) {
      console.warn(`[${tag}] mc_suspended_purge failed`, codeOf(error))
      return isMissingFunction(error) ? { status: 'unavailable' } : { status: 'failed' }
    }
    if (!isRecord(data) || typeof data.purged !== 'boolean') {
      console.warn(`[${tag}] mc_suspended_purge returned an unexpected shape`)
      return { status: 'failed' }
    }
    purged = data.purged
    reason = typeof data.reason === 'string' && /^[a-z_]{1,40}$/.test(data.reason) ? data.reason : 'unknown'
  } catch {
    console.warn(`[${tag}] mc_suspended_purge threw`)
    return { status: 'failed' }
  }
  if (!purged) return { status: 'kept', reason }

  // The data is already gone and the age row now says "child", so clients will not call child-claim again:
  // retry deleteUser once right away instead of leaving it to the next cron run.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { error } = await client.auth.admin.deleteUser(userId)
      if (!error) return { status: 'deleted' }
      console.warn(`[${tag}] deleteUser failed (attempt ${attempt})`, codeOf(error))
    } catch {
      console.warn(`[${tag}] deleteUser threw (attempt ${attempt})`)
    }
  }
  return { status: 'failed' }
}

// ---------------------------------------------------------------------------
// GET /api/cron/purge-suspended
// ---------------------------------------------------------------------------

export interface PurgeCronDeps {
  /** Service-role client; null when SUPABASE_SECRET_KEY / URL are missing → 503. A throw counts as null. */
  getServiceClient(): PurgeAdminClient | null
  /** CRON_SECRET, read per request. Missing or shorter than 16 characters → 503 cron_unconfigured. */
  cronSecret(): string | undefined
  /** Clock for the time budget (ms). */
  now?: () => number
  /** Users handled per run (default PURGE_BATCH_LIMIT). */
  batchLimit?: number
  /** Candidates asked from mc_suspended_due (default PURGE_CANDIDATE_LIMIT). */
  candidateLimit?: number
  timeBudgetMs?: number
  /** Uniform random number in [0, 1) for the shuffle (default: node:crypto). */
  random?: () => number
}

const MESSAGES = {
  method: 'GET만 지원해요.',
  unconfigured: 'CRON_SECRET이 설정되지 않았어요.',
  unauthorized: '인증이 필요해요.',
  unavailable: '지금은 정지 계정을 정리할 수 없어요.',
  failed: '정지 계정을 정리하지 못했어요.',
}

const errorBody = (status: number, message: string, code: string) => json(status, { error: message, code })

/** Constant-time comparison of the bearer token with the secret (lengths compared first). */
export function secretMatches(given: string | null, secret: string): boolean {
  if (given === null) return false
  const a = Buffer.from(given, 'utf8')
  const b = Buffer.from(secret, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** user_ids of mc_suspended_due: strings only, at most `limit`. null when the shape is wrong. */
function dueIds(data: unknown, limit: number): string[] | null {
  if (!isRecord(data) || !Array.isArray(data.user_ids)) return null
  return data.user_ids.filter((id): id is string => typeof id === 'string' && id !== '').slice(0, limit)
}

const RANDOM_RANGE = 2 ** 32
const cryptoRandom = (): number => randomInt(RANDOM_RANGE) / RANDOM_RANGE

/** Fisher–Yates shuffle into a new array. Out-of-range random values are clamped, never thrown. */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const r = random()
    const j = Math.min(i, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * (i + 1))))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function createPurgeSuspendedHandler(deps: PurgeCronDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now
  const batchLimit = deps.batchLimit ?? PURGE_BATCH_LIMIT
  const candidateLimit = deps.candidateLimit ?? PURGE_CANDIDATE_LIMIT
  const random = deps.random ?? cryptoRandom
  const timeBudgetMs = deps.timeBudgetMs ?? PURGE_TIME_BUDGET_MS
  const tag = 'purge-suspended'

  return async (request) => {
    const started = now()
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ error: MESSAGES.method, code: 'method_not_allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'GET' },
      })
    }

    const secret = deps.cronSecret()?.trim() ?? ''
    if (secret.length < CRON_SECRET_MIN_LENGTH) {
      console.warn(`[${tag}] CRON_SECRET is not configured`)
      return errorBody(503, MESSAGES.unconfigured, 'cron_unconfigured')
    }
    if (!secretMatches(bearerToken(request.headers.get('authorization')), secret)) {
      return errorBody(401, MESSAGES.unauthorized, 'unauthorized')
    }

    let client: PurgeAdminClient | null
    try {
      client = deps.getServiceClient()
    } catch {
      client = null
    }
    if (!client) {
      console.warn(`[${tag}] service client is not configured`)
      return errorBody(503, MESSAGES.unavailable, 'purge_unavailable')
    }

    let ids: string[]
    try {
      const { data, error } = await client.rpc('mc_suspended_due', { p_limit: candidateLimit })
      if (error) {
        console.warn(`[${tag}] mc_suspended_due failed`, codeOf(error))
        return isMissingFunction(error) ? errorBody(503, MESSAGES.unavailable, 'purge_unavailable') : errorBody(500, MESSAGES.failed, 'purge_failed')
      }
      const parsed = dueIds(data, candidateLimit)
      if (!parsed) {
        console.warn(`[${tag}] mc_suspended_due returned an unexpected shape`)
        return errorBody(500, MESSAGES.failed, 'purge_failed')
      }
      ids = parsed
    } catch {
      console.warn(`[${tag}] mc_suspended_due threw`)
      return errorBody(500, MESSAGES.failed, 'purge_failed')
    }

    // `due` is the number of candidates returned (at most candidateLimit, not every due user). A random
    // batchLimit of them is handled this run; the rest count as skipped and are candidates again next run.
    const batch = shuffled(ids, random).slice(0, batchLimit)
    let purged = 0
    let skipped = 0
    let failed = 0
    let reached = 0
    for (const id of batch) {
      if (now() - started >= timeBudgetMs) {
        console.warn(`[${tag}] time budget reached; the rest waits for the next run`)
        break
      }
      reached += 1
      const outcome = await purgeSuspendedAccount(client, id, tag)
      if (outcome.status === 'deleted') purged += 1
      else if (outcome.status === 'kept') skipped += 1
      else failed += 1
    }
    // Users not picked for this batch or not started because of the time budget count as skipped
    // (they are due again next run), so purged + skipped + failed === due.
    skipped += ids.length - reached

    console.info(`[${tag}] done`, { due: ids.length, purged, skipped, failed })
    return json(200, { ok: true, due: ids.length, purged, skipped, failed })
  }
}
