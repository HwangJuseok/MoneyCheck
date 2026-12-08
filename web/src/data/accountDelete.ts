// Account deletion (web). POST /api/account-delete removes my account on the server; if I am the last
// member the whole 가계부 goes with it. Apple users re-authenticate with Apple first so the server can
// revoke the Sign in with Apple token (Apple's account-deletion rule): we leave for Apple with
// `/?account-delete=1`, and on return the fresh `provider_refresh_token` is kept in memory only.
// Pure helpers are exported for tests; side effects take their dependencies as arguments.

import type { Session } from '@supabase/supabase-js'
import { createMemoryStorage, removeKeysWithPrefix, type KeyValueStorage } from './storage'

export const ACCOUNT_DELETE_ENDPOINT = '/api/account-delete'
/** What the user must type (and what the server checks in `confirm`). */
export const ACCOUNT_DELETE_CONFIRM = '계정 삭제'
/** sessionStorage: Date.now() when the Apple re-authentication started. */
export const PENDING_DELETE_KEY = 'mc.pendingAccountDelete'
/** sessionStorage: user id that started it (the return must be the same account). */
export const PENDING_DELETE_USER_KEY = 'mc.pendingAccountDeleteUser'
/** Query parameter on the Apple redirect back. */
export const ACCOUNT_DELETE_PARAM = 'account-delete'
export const PENDING_MAX_AGE_MS = 10 * 60 * 1000
const REQUEST_TIMEOUT_MS = 40_000

export const ACCOUNT_DELETED_MESSAGE = '계정을 삭제했어요.'
export const APPLE_MANUAL_UNLINK_MESSAGE = 'Apple ID 설정 → Apple로 로그인에서 MoneyCheck 연결을 직접 해제해 주세요.'
export const APPLE_OTHER_ACCOUNT_MESSAGE = '다른 계정으로 로그인했어요. 계정 삭제를 처음부터 다시 시작해 주세요.'

export type AppleRevoke = 'revoked' | 'failed' | 'skipped' | 'not_applicable'

export interface AccountDeleteResult {
  ok: true
  householdDeleted: boolean
  appleRevoke: AppleRevoke
}

export type AppleDeletePayload = { client: 'web'; refreshToken: string } | null

export interface AccountDeleteBody {
  confirm: string
  apple: AppleDeletePayload
}

export class AccountDeleteError extends Error {
  readonly status: number | null
  readonly code: string | null
  constructor(message: string, status: number | null = null, code: string | null = null) {
    super(message)
    this.name = 'AccountDeleteError'
    this.status = status
    this.code = code
  }
}

// ---------------------------------------------------------------------------
// Pure helpers

/** 409 guardian_has_children: a guardian with open child accounts cannot leave / delete the account. */
export const GUARDIAN_HAS_CHILDREN_MESSAGE =
  '자녀 계정이 연결되어 있어서 할 수 없어요. 먼저 설정 → 계정 및 가족 공유 → 자녀 계정에서 동의를 철회해 주세요.'

const ERROR_MESSAGES: Record<string, string> = {
  confirm_mismatch: `확인 문구가 맞지 않아요. '${ACCOUNT_DELETE_CONFIRM}'를 정확히 입력해 주세요.`,
  unauthorized: '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.',
  rate_limited: '잠시 뒤에 다시 시도해 주세요.',
  delete_failed: '계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.',
  delete_unavailable: '지금은 계정을 삭제할 수 없어요. 잠시 후 다시 시도해 주세요.',
  guardian_has_children: GUARDIAN_HAS_CHILDREN_MESSAGE,
}
export const NETWORK_ERROR_MESSAGE = '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'

/** Error code / HTTP status → Korean message (known codes first, then status, then a generic text). */
export function accountDeleteErrorMessage(code: string | null | undefined, status: number | null | undefined): string {
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code]
  if (status == null) return NETWORK_ERROR_MESSAGE
  if (status === 400) return ERROR_MESSAGES.confirm_mismatch
  if (status === 401 || status === 403) return ERROR_MESSAGES.unauthorized
  if (status === 409) return ERROR_MESSAGES.guardian_has_children
  if (status === 429) return ERROR_MESSAGES.rate_limited
  if (status === 503) return ERROR_MESSAGES.delete_unavailable
  return ERROR_MESSAGES.delete_failed
}

/** The typed confirmation matches (surrounding spaces ignored). */
export function isDeleteConfirmText(text: string): boolean {
  return text.trim() === ACCOUNT_DELETE_CONFIRM
}

/** Signed in with Apple (app_metadata.providers includes 'apple', or the primary provider is Apple). */
export function isAppleUser(session: Pick<Session, 'user'> | null | undefined): boolean {
  const meta = (session?.user?.app_metadata ?? {}) as { provider?: unknown; providers?: unknown }
  const providers = Array.isArray(meta.providers) ? meta.providers : []
  return providers.includes('apple') || meta.provider === 'apple'
}

/** Where Apple sends the browser back after re-authentication. */
export function appleReturnUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/?${ACCOUNT_DELETE_PARAM}=1`
}

/** The URL carries the account-delete return marker. */
export function hasAccountDeleteParam(search: string): boolean {
  return new URLSearchParams(search).has(ACCOUNT_DELETE_PARAM)
}

/** Same URL without the marker (other query params and the hash are kept). */
export function stripAccountDeleteParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(ACCOUNT_DELETE_PARAM)
  return url.toString()
}

/** The stored start time exists and is less than 10 minutes old (and not in the future). */
export function isPendingFresh(raw: string | null | undefined, now: number): boolean {
  if (!raw) return false
  const at = Number(raw)
  if (!Number.isFinite(at) || at <= 0) return false
  const age = now - at
  return age >= 0 && age < PENDING_MAX_AGE_MS
}

/** Body for /api/account-delete; an empty / missing token sends apple: null. */
export function accountDeleteBody(appleRefreshToken: string | null | undefined): AccountDeleteBody {
  const token = appleRefreshToken?.trim()
  return { confirm: ACCOUNT_DELETE_CONFIRM, apple: token ? { client: 'web', refreshToken: token } : null }
}

/** After a successful delete: the Apple link was not revoked by the server, so the user must unlink it. */
export function needsManualAppleUnlink(appleUser: boolean, result: Pick<AccountDeleteResult, 'appleRevoke'>): boolean {
  return appleUser && result.appleRevoke !== 'revoked'
}

function isAppleRevoke(value: unknown): value is AppleRevoke {
  return value === 'revoked' || value === 'failed' || value === 'skipped' || value === 'not_applicable'
}

// ---------------------------------------------------------------------------
// Apple re-authentication round trip (sessionStorage + in-memory token)

export interface PendingReturn {
  /** The return belongs to this deletion flow (marker present and started < 10 min ago). */
  active: boolean
  /** Started by another account than the one now signed in. */
  otherAccount: boolean
}

/** window.sessionStorage, or a memory stand-in (the Apple round trip then simply finds no marker). */
export function browserSessionStorage(): KeyValueStorage {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage
  } catch {
    // blocked storage
  }
  return createMemoryStorage()
}

export function startPendingDelete(storage: KeyValueStorage, userId: string, now: number): void {
  try {
    storage.setItem(PENDING_DELETE_KEY, String(now))
    storage.setItem(PENDING_DELETE_USER_KEY, userId.toLowerCase())
  } catch {
    // best effort
  }
}

export function clearPendingDelete(storage: KeyValueStorage): void {
  try {
    storage.removeItem(PENDING_DELETE_KEY)
    storage.removeItem(PENDING_DELETE_USER_KEY)
  } catch {
    // best effort
  }
}

/** Reads (and clears) the pending marker on return from Apple. */
export function takePendingReturn(storage: KeyValueStorage, search: string, userId: string, now: number): PendingReturn {
  if (!hasAccountDeleteParam(search)) return { active: false, otherAccount: false }
  let at: string | null = null
  let startedBy: string | null = null
  try {
    at = storage.getItem(PENDING_DELETE_KEY)
    startedBy = storage.getItem(PENDING_DELETE_USER_KEY)
  } catch {
    // unavailable storage → not active
  }
  clearPendingDelete(storage)
  if (!isPendingFresh(at, now)) return { active: false, otherAccount: false }
  const otherAccount = startedBy != null && startedBy !== userId.toLowerCase()
  return { active: !otherAccount, otherAccount }
}

let appleRefreshToken: string | null = null
let reopenRequested = false

/** Keeps the Apple refresh token in memory (never stored) and asks the account page to reopen the confirm. */
export function rememberAppleReturn(token: string | null | undefined): void {
  appleRefreshToken = token?.trim() || null
  reopenRequested = true
}

/**
 * True after an Apple return until the confirm is closed (forgetAppleRefreshToken): the account page opens
 * the delete confirm by itself. Not consumed on read, so StrictMode's double state initializers agree.
 */
export function isReopenRequested(): boolean {
  return reopenRequested
}

export function currentAppleRefreshToken(): string | null {
  return appleRefreshToken
}

export function forgetAppleRefreshToken(): void {
  appleRefreshToken = null
  reopenRequested = false
}

// ---------------------------------------------------------------------------
// Request

/** POST /api/account-delete. Throws AccountDeleteError (Korean message) on any failure. */
export async function requestAccountDelete(
  token: string,
  appleToken: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<AccountDeleteResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetchImpl(ACCOUNT_DELETE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(accountDeleteBody(appleToken)),
      signal: controller.signal,
    })
  } catch {
    throw new AccountDeleteError(NETWORK_ERROR_MESSAGE)
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // static host 404 / HTML error page
  }
  const fields = (payload ?? {}) as { ok?: unknown; householdDeleted?: unknown; appleRevoke?: unknown; code?: unknown }
  if (!res.ok || fields.ok !== true) {
    const code = typeof fields.code === 'string' ? fields.code : null
    const status = res.ok ? 500 : res.status
    throw new AccountDeleteError(accountDeleteErrorMessage(code, status), status, code)
  }
  return {
    ok: true,
    householdDeleted: fields.householdDeleted === true,
    appleRevoke: isAppleRevoke(fields.appleRevoke) ? fields.appleRevoke : 'not_applicable',
  }
}

// ---------------------------------------------------------------------------
// Notice for the login screen after a deletion (memory only, gone on reload)

let deletedNotice: string[] | null = null

export function setDeletedNotice(lines: string[] | null): void {
  deletedNotice = lines && lines.length > 0 ? lines : null
}

export function getDeletedNotice(): string[] | null {
  return deletedNotice
}

// ---------------------------------------------------------------------------
// Local sign-out after a deletion

/**
 * Drops this browser's login after the account was deleted on the server, so the user is never left
 * signed in to an account that no longer exists. Tries `signOutLocal` (supabase-js signOut with
 * scope 'local') first; whatever it does (resolves with an error, throws, or succeeds), every stored
 * auth key starting with `authStorageKey` (the session, its `-code-verifier` / `-user` companions) is
 * then removed from `storage` as well. Never throws.
 */
export async function dropLocalAuthSession(
  signOutLocal: () => Promise<unknown>,
  storage: KeyValueStorage,
  authStorageKey: string | null,
): Promise<void> {
  try {
    await signOutLocal()
  } catch {
    // The account is gone on the server; removing the stored session below is enough.
  }
  if (authStorageKey) removeKeysWithPrefix(storage, authStorageKey)
}
