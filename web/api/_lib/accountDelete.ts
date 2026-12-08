// POST /api/account-delete — deletes the signed-in user's account (App Store Guideline 5.1.1(v)).
// Used by api/account-delete.ts. Flow: auth → confirm phrase → rate limit → open children check
// (mc_guardian_open_children, 0005) → Apple revoke (best effort) → mc_delete_account_data
// (supabase/migrations/0004, idempotent) → auth.admin.deleteUser.
// Logs carry only short codes: never tokens, keys or database messages.

import { DELETE_CONFIRM_PHRASE, DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig.js'
import { APPLE_MAX_TOKEN_CHARS, type AppleRevokeInput, type AppleRevokeStatus } from './appleAuth.js'
import { bearerToken, json, type RateLimiter } from './ocrCore.js'

/** The part of the service-role Supabase client this file needs (lets tests pass a fake). */
export interface AdminClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>
  auth: { admin: { deleteUser(id: string): PromiseLike<{ error: unknown }> } }
}

export interface VerifiedUser {
  id: string
  /** Sign-in providers of the account, e.g. ['email'], ['apple']. */
  providers: string[]
}

export interface AccountDeleteDeps {
  /** The user for a Supabase access token, or null when it is invalid. A throw → 503. */
  verifyUser(token: string): Promise<VerifiedUser | null>
  /** Service-role client; null when SUPABASE_SECRET_KEY / URL are missing → 503. */
  getServiceClient(): AdminClient | null
  /** Revokes Sign in with Apple (see appleAuth.revokeForDeletion). Should not throw; a throw counts as 'failed'. */
  revokeApple(apple: AppleRevokeInput): Promise<AppleRevokeStatus>
  /** Per-instance limiter, 5 requests per 10 minutes per user. */
  rateLimiter: RateLimiter
}

export const ACCOUNT_DELETE_RATE_LIMIT = { requests: 5, windowMs: 10 * 60 * 1000 }

const MESSAGES = {
  method: 'POST만 지원해요.',
  unauthorized: '로그인이 필요해요.',
  expired: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  authUnavailable: '로그인 확인에 실패했어요. 잠시 후 다시 시도해 주세요.',
  badRequest: '요청 형식이 올바르지 않아요.',
  confirmMismatch: '확인 문구가 맞지 않아요.',
  rateLimited: '잠시 후 다시 시도해 주세요.',
  unavailable: '지금은 계정을 삭제할 수 없어요. 잠시 후 다시 시도해 주세요.',
  failed: '계정을 삭제하지 못했어요. 다시 시도해 주세요.',
  guardianHasChildren: '자녀 계정을 먼저 정리해 주세요.',
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const errorBody = (status: number, message: string, code: string, extra: Record<string, unknown> = {}) => json(status, { error: message, code, ...extra })

/** Only the PostgREST / Postgres / auth error code, never the message. */
function errorCode(error: unknown): string {
  const code = isRecord(error) && (typeof error.code === 'string' || typeof error.code === 'number') ? String(error.code) : ''
  return /^[A-Za-z0-9_]{1,32}$/.test(code) ? code : 'unknown'
}

const tokenString = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= APPLE_MAX_TOKEN_CHARS

/** undefined → invalid shape; null → nothing to revoke. */
export function parseAppleInput(value: unknown): AppleRevokeInput | undefined {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) return undefined
  if (value.client === 'ios' && tokenString(value.authorizationCode)) return { client: 'ios', authorizationCode: value.authorizationCode }
  if (value.client === 'web' && tokenString(value.refreshToken)) return { client: 'web', refreshToken: value.refreshToken }
  return undefined
}

export function createAccountDeleteHandler(deps: AccountDeleteDeps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: MESSAGES.method, code: 'method_not_allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'POST' },
      })
    }

    const token = bearerToken(request.headers.get('authorization'))
    if (!token) return errorBody(401, MESSAGES.unauthorized, 'unauthorized')
    let user: VerifiedUser | null
    try {
      user = await deps.verifyUser(token)
    } catch {
      console.warn('[account-delete] auth check failed')
      return errorBody(503, MESSAGES.authUnavailable, 'auth_unavailable')
    }
    if (!user) return errorBody(401, MESSAGES.expired, 'unauthorized')

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errorBody(400, MESSAGES.badRequest, 'bad_request')
    }
    if (!isRecord(body)) return errorBody(400, MESSAGES.badRequest, 'bad_request')
    if (typeof body.confirm !== 'string' || body.confirm.trim() !== DELETE_CONFIRM_PHRASE) {
      return errorBody(400, MESSAGES.confirmMismatch, 'confirm_mismatch')
    }

    if (!deps.rateLimiter.hit(user.id)) return errorBody(429, MESSAGES.rateLimited, 'rate_limited')

    let client: AdminClient | null
    try {
      client = deps.getServiceClient()
    } catch {
      client = null
    }
    if (!client) {
      console.warn('[account-delete] service client is not configured (SUPABASE_SECRET_KEY)')
      return errorBody(503, MESSAGES.unavailable, 'delete_unavailable')
    }

    const apple = parseAppleInput(body.apple)
    if (apple === undefined) return errorBody(400, MESSAGES.badRequest, 'bad_request')

    // A guardian with open child links (pending consent or an active child) must end them first, so no
    // child account is left without its guardian. PGRST202 = function missing (0005 not applied yet, so
    // there can be no child links) → go on.
    try {
      const { data, error } = await client.rpc('mc_guardian_open_children', { p_user_id: user.id })
      if (error && !(isRecord(error) && error.code === 'PGRST202')) {
        console.warn('[account-delete] mc_guardian_open_children failed', errorCode(error))
        return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
      }
      if (!error) {
        const open = typeof data === 'number' ? data : typeof data === 'string' && /^\d+$/.test(data) ? Number(data) : NaN
        if (!Number.isFinite(open)) {
          console.warn('[account-delete] mc_guardian_open_children returned an unexpected shape')
          return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
        }
        if (open > 0) return errorBody(409, MESSAGES.guardianHasChildren, 'guardian_has_children')
      }
    } catch {
      console.warn('[account-delete] mc_guardian_open_children threw')
      return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
    }

    // Best effort: a failed revoke does not block deletion (the user can still remove the app in
    // Settings → Apple ID → Sign in with Apple).
    let appleRevoke: AppleRevokeStatus = 'not_applicable'
    if (apple && user.providers.includes('apple')) {
      try {
        appleRevoke = await deps.revokeApple(apple)
      } catch {
        appleRevoke = 'failed'
      }
    }

    let householdDeleted: boolean
    try {
      const { data, error } = await client.rpc('mc_delete_account_data', {
        p_user_id: user.id,
        p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD,
        p_delete_created_rows: DELETE_CREATED_ROWS,
      })
      if (error) {
        console.warn('[account-delete] mc_delete_account_data failed', errorCode(error))
        return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
      }
      householdDeleted = isRecord(data) && data.household_deleted === true
    } catch {
      console.warn('[account-delete] mc_delete_account_data threw')
      return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
    }

    // The data RPC is idempotent, so a retry after a failure here is safe.
    try {
      const { error } = await client.auth.admin.deleteUser(user.id)
      if (error) {
        console.warn('[account-delete] deleteUser failed', errorCode(error))
        return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
      }
    } catch {
      console.warn('[account-delete] deleteUser threw')
      return errorBody(500, MESSAGES.failed, 'delete_failed', { retryable: true })
    }

    return json(200, { ok: true, householdDeleted, appleRevoke })
  }
}
