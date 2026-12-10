// Age check (만 14세 이상 / 미만) before the 가계부 loads (docs/CHILD_CONSENT_PLAN.md §3).
// The login screen asks the question and stores the answer in localStorage `mc.ageGate` (30 min); after
// sign-in resolveAgeAfterLogin() reads my_age_status() and either confirms 14+, claims the child invite
// code (POST /api/child-claim), or asks again (App phase 'ageGate'). An RPC failure lets this launch pass
// (asked again next launch). An existing account that answered "under 14" without a valid invite code is
// suspended for 7 days instead of deleted (docs/AGE_SUSPENSION_PLAN.md §2-3, App phase 'ageSuspended');
// the suspension is read from my_age_suspension() and never cached. The store keeps the status for UI restrictions (children cannot invite /
// join / leave / create a 가계부, and the AI toggle belongs to the guardian).
// Pure helpers are exported for tests; side effects take their dependencies as arguments.

import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { currentSession } from './auth'
import { browserStorage, readJson, writeJson, type KeyValueStorage } from './storage'
import { getSupabase } from './supabase'

export const AGE_GATE_KEY = 'mc.ageGate'
/** Last known status per user (fast launch without waiting for my_age_status). */
export const AGE_STATUS_CACHE_KEY = 'mc.ageStatus'
export const AGE_GATE_TTL_MS = 30 * 60 * 1000
export const AGE_SOURCE = 'web'
export const CHILD_CODE_LENGTH = 10

export const CHILD_INVITE_CHECK_ENDPOINT = '/api/child-invite-check'
export const CHILD_CLAIM_ENDPOINT = '/api/child-claim'
const REQUEST_TIMEOUT_MS = 30_000

// User-visible text (§3 screens 1–3, 7)
export const AGE_QUESTION = '만 14세 이상인가요?'
export const AGE_ADULT_LABEL = '네, 만 14세 이상이에요'
export const AGE_CHILD_LABEL = '아니요, 만 14세 미만이에요'
export const CHILD_GUIDE_TITLE = '보호자에게 초대를 요청하세요'
export const CHILD_GUIDE_TEXT =
  '엄마나 아빠 같은 보호자가 먼저 허락해야 쓸 수 있어요. 보호자에게 받은 자녀 초대 코드 10자리를 적어 주세요.'
export const CODE_MISMATCH_MESSAGE = '코드가 맞지 않아요. 보호자에게 다시 물어봐 주세요.'
/** Under the two choices, always visible (login and age-check screens). */
export const AGE_CHOICE_NOTE = '만 14세 미만을 고르면 보호자에게 받은 초대 코드가 있어야 쓸 수 있어요.'
/** Age-check screen intro for an existing user (after the "… 계정으로 로그인했어요." prefix). */
export const AGE_EXISTING_USER_INTRO =
  '처음 한 번만 물어봐요. 만 14세 미만인데 보호자 초대 코드가 없으면 가계부를 7일 동안 멈춰요. 그 안에 풀지 않으면 계정을 지워요.'
export const NO_CODE_LABEL = '코드가 없어요'
/** "코드가 없어요" → one confirmation (existing account: 7-day suspension, brand-new account: deleted). */
export const NO_CODE_CONFIRM_TITLE = '코드 없이 계속할까요?'
export const NO_CODE_CONFIRM_MESSAGE =
  '보호자 허락이 없으면 쓸 수 없어요. 쓰던 가계부는 7일 동안 멈춰 두고 지우지 않아요. 7일 안에 나이를 다시 고르거나 보호자 초대 코드를 넣으면 다시 쓸 수 있어요. 그대로 7일이 지나면 계정을 지워요. 방금 가입해서 쓰던 내용이 없는 계정은 바로 지워요.'
export const NO_CODE_CONFIRM_LABEL = '확인했어요'
export const CHILD_SIGNUP_BLOCKED_MESSAGE = '보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.'
/** Login-screen notice after the server deleted a suspended account whose 7 days ran out. */
export const SUSPEND_EXPIRED_DELETED_MESSAGE = '나이 확인 기간 7일이 지나서 계정을 지웠어요.'
// Suspension screen (App phase 'ageSuspended')
export const SUSPENDED_TITLE = '나이 확인이 필요해요'
export const SUSPENDED_MESSAGE =
  '만 14세 미만이라고 답해서 가계부를 잠시 멈췄어요. 내역은 지우지 않고 그대로 두었어요. 멈춘 동안에는 가계부를 보거나 고칠 수 없어요.'
export const SUSPENDED_ADULT_LABEL = '잘못 눌렀어요, 만 14세 이상이에요'
export const SUSPENDED_CODE_LABEL = '보호자 초대 코드 넣기'
export const SUSPENDED_LOGOUT_LABEL = '로그아웃'

/** "N일 뒤 삭제돼요" / 0 → "오늘 삭제돼요". */
export function suspensionDaysLabel(daysLeft: number): string {
  return daysLeft <= 0 ? '오늘 삭제돼요' : `${daysLeft}일 뒤 삭제돼요`
}
export const CHILD_INTRO_MESSAGE =
  '보호자가 허락해서 가계부를 쓸 수 있어요. 내 이메일과 이름, 내가 적은 가계부 내용을 저장해요. 그만 쓰고 싶으면 보호자에게 말하거나 설정에서 계정을 지울 수 있어요.'
export const CHILD_AI_BY_GUARDIAN = 'AI 영수증 인식은 보호자가 정해요'
export const AGE_CHECK_UNAVAILABLE_MESSAGE = '지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'
export const AGE_RATE_LIMITED_MESSAGE = '잠시 뒤에 다시 시도해 주세요.'

/** Before claiming a code while in a 가계부: moving to the guardian's 가계부 leaves the current one. */
export const CLAIM_MOVE_TITLE = '보호자의 가계부로 옮길까요?'
export const CLAIM_MOVE_SOLE_MESSAGE = '지금 가계부에 혼자라 보호자의 가계부로 옮기면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요.'
export const CLAIM_MOVE_SHARED_MESSAGE = '보호자의 가계부로 옮겨요. 지금 가계부와 내역은 남은 가족에게 그대로 남아요.'
export const CLAIM_MOVE_UNKNOWN_MESSAGE =
  '보호자의 가계부로 옮겨요. 지금 가계부에 혼자라면 이 가계부와 모든 내역이 서버에서 삭제되고 되돌릴 수 없어요.'
export const CLAIM_MOVE_LABEL = '옮기기'

/** soleMember: true / false / null (not known). */
export function claimMoveMessage(soleMember: boolean | null): string {
  return soleMember === true ? CLAIM_MOVE_SOLE_MESSAGE : soleMember === false ? CLAIM_MOVE_SHARED_MESSAGE : CLAIM_MOVE_UNKNOWN_MESSAGE
}

/** The user's 가계부: loading / none / the only member / others remain / lookup failed. */
export type Membership = 'loading' | 'none' | 'sole' | 'shared' | 'unknown'

/** my_household() lookup (passed in, e.g. data/household.ts myHousehold) → membership. Never throws. */
export async function loadMembership(lookup: () => Promise<{ members: readonly unknown[] } | null>): Promise<Membership> {
  try {
    const household = await lookup()
    if (household == null) return 'none'
    return household.members.length <= 1 ? 'sole' : 'shared'
  } catch {
    return 'unknown'
  }
}

/**
 * Suspension screen: membership without relying on my_household(), which 0008 refuses (age_suspended) while
 * suspended in a 가계부. Order: my_age_suspension() `membership` (0008) → my_household() via loadMembership
 * (a server without 0008, or the RPC failed) → 'unknown'. Never throws.
 */
export async function loadSuspendedMembership(
  rpc: RpcCall,
  lookup: () => Promise<{ members: readonly unknown[] } | null>,
): Promise<Membership> {
  try {
    const info = parseAgeSuspension(await rpc('my_age_suspension'))
    if (info?.suspended && info.membership) return info.membership
  } catch {
    // fall back to my_household()
  }
  return loadMembership(lookup)
}

/** true = sole member, false = others remain, null = not known. */
export const soleMemberOf = (m: Membership): boolean | null => (m === 'sole' ? true : m === 'shared' ? false : null)

// ---------------------------------------------------------------------------
// Types

export type AgeAnswer = 'adult' | 'child'
export type AgeStatus = 'unknown' | 'adult' | 'child'

export interface StoredAgeGate {
  answer: AgeAnswer
  code: string | null
  at: number
}

export interface ChildInfo {
  aiConsent: boolean
}

export interface AgeStatusInfo {
  status: AgeStatus
  confirmedAt: string | null
  canSelfConfirm: boolean
  child: ChildInfo | null
}

/** A 7-day suspension (docs/AGE_SUSPENSION_PLAN.md). daysLeft null = not known (no countdown shown). */
export interface AgeSuspension {
  deleteAfter: string | null
  daysLeft: number | null
}

/** my_age_suspension() `membership` (0008): set only while suspended. */
export type SuspensionMembership = 'none' | 'sole' | 'shared'

/** my_age_suspension() answer. */
export interface AgeSuspensionInfo extends AgeSuspension {
  suspended: boolean
  expired: boolean
  /** null = not sent (not suspended, or a server without 0008) or not a known value. */
  membership: SuspensionMembership | null
}

/** Why the server deleted the account: no invite code (new account) / the 7-day suspension ran out. */
export type AgeDeletion = 'blocked' | 'expired'

/** Login-screen notice lines for a deleted account. */
export function accountDeletedNotice(reason: AgeDeletion): string[] {
  return [reason === 'expired' ? SUSPEND_EXPIRED_DELETED_MESSAGE : CHILD_SIGNUP_BLOCKED_MESSAGE]
}

// ---------------------------------------------------------------------------
// Pure helpers

/** Invite code input: letters / digits only, upper case, at most 10 characters. */
export function normalizeChildCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, CHILD_CODE_LENGTH)
}

export function isChildCodeComplete(code: string): boolean {
  return normalizeChildCode(code).length === CHILD_CODE_LENGTH
}

/** Stored answer → valid and younger than 30 minutes (not in the future), else null. */
export function parseStoredAgeGate(value: unknown, now: number): StoredAgeGate | null {
  if (!value || typeof value !== 'object') return null
  const o = value as { answer?: unknown; code?: unknown; at?: unknown }
  if (o.answer !== 'adult' && o.answer !== 'child') return null
  const at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : NaN
  if (!(at > 0)) return null
  const age = now - at
  if (age < 0 || age >= AGE_GATE_TTL_MS) return null
  const code = typeof o.code === 'string' && o.code.length > 0 ? normalizeChildCode(o.code) : null
  return { answer: o.answer, code: o.answer === 'child' ? code : null, at }
}

export function saveAgeGate(storage: KeyValueStorage, answer: AgeAnswer, code: string | null, now: number): void {
  writeJson(storage, AGE_GATE_KEY, { answer, code: answer === 'child' && code ? normalizeChildCode(code) : null, at: now })
}

/** Reads the stored answer; an expired / broken one is removed and null returned. */
export function readAgeGate(storage: KeyValueStorage, now: number): StoredAgeGate | null {
  const raw = readJson<unknown>(storage, AGE_GATE_KEY)
  const parsed = parseStoredAgeGate(raw, now)
  if (!parsed && raw != null) clearAgeGate(storage)
  return parsed
}

export function clearAgeGate(storage: KeyValueStorage): void {
  try {
    storage.removeItem(AGE_GATE_KEY)
  } catch {
    // best effort
  }
}

/** my_age_status() / confirm_age_14_plus() answer (object or one-row array) → info; malformed → null. */
export function parseAgeStatus(data: unknown): AgeStatusInfo | null {
  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row !== 'object') return null
  const o = row as { status?: unknown; confirmed_at?: unknown; can_self_confirm?: unknown; child?: unknown }
  if (o.status !== 'unknown' && o.status !== 'adult' && o.status !== 'child') return null
  const childRaw = o.child && typeof o.child === 'object' ? (o.child as { ai_consent?: unknown }) : null
  return {
    status: o.status,
    confirmedAt: typeof o.confirmed_at === 'string' ? o.confirmed_at : null,
    canSelfConfirm: o.can_self_confirm === true,
    child: o.status === 'child' ? { aiConsent: childRaw?.ai_consent === true } : null,
  }
}

function parseDaysLeft(value: unknown, deleteAfter: string | null, now: number): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.ceil(value))
  const at = deleteAfter ? Date.parse(deleteAfter) : NaN
  if (Number.isFinite(at)) return Math.max(0, Math.ceil((at - now) / 86_400_000))
  return null
}

function parseSuspensionMembership(value: unknown): SuspensionMembership | null {
  return value === 'none' || value === 'sole' || value === 'shared' ? value : null
}

/**
 * my_age_suspension() answer {suspended, suspended_at, delete_after, days_left, expired, membership (0008)}
 * (object or one-row array) → info; malformed → null (treated as not suspended).
 */
export function parseAgeSuspension(data: unknown, now: number = Date.now()): AgeSuspensionInfo | null {
  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row !== 'object') return null
  const o = row as { suspended?: unknown; delete_after?: unknown; days_left?: unknown; expired?: unknown; membership?: unknown }
  if (typeof o.suspended !== 'boolean') return null
  const deleteAfter = typeof o.delete_after === 'string' ? o.delete_after : null
  return {
    suspended: o.suspended,
    expired: o.suspended && o.expired === true,
    deleteAfter,
    daysLeft: parseDaysLeft(o.days_left, deleteAfter, now),
    membership: parseSuspensionMembership(o.membership),
  }
}

/** 409 age_suspended body {suspended:true, deleteAfter, daysLeft} → suspension. */
export function parseSuspensionBody(body: Record<string, unknown>, now: number = Date.now()): AgeSuspension {
  const deleteAfter = typeof body.deleteAfter === 'string' ? body.deleteAfter : null
  return { deleteAfter, daysLeft: parseDaysLeft(body.daysLeft, deleteAfter, now) }
}

interface CachedAgeStatus {
  userId: string
  status: 'adult' | 'child'
  aiConsent: boolean
}

export function readCachedAgeStatus(storage: KeyValueStorage, userId: string): AgeStatusInfo | null {
  const raw = readJson<CachedAgeStatus>(storage, AGE_STATUS_CACHE_KEY)
  if (!raw || raw.userId !== userId || (raw.status !== 'adult' && raw.status !== 'child')) return null
  return {
    status: raw.status,
    confirmedAt: null,
    canSelfConfirm: false,
    child: raw.status === 'child' ? { aiConsent: raw.aiConsent === true } : null,
  }
}

export function writeCachedAgeStatus(storage: KeyValueStorage, userId: string, info: AgeStatusInfo | null): void {
  if (!info || info.status === 'unknown') {
    try {
      storage.removeItem(AGE_STATUS_CACHE_KEY)
    } catch {
      // best effort
    }
    return
  }
  writeJson(storage, AGE_STATUS_CACHE_KEY, { userId, status: info.status, aiConsent: info.child?.aiConsent === true })
}

// ---------------------------------------------------------------------------
// Requests

interface JsonResponse {
  /** HTTP status, or null when the request never got an answer (network / timeout). */
  status: number | null
  body: Record<string, unknown>
}

export async function postJson(
  endpoint: string,
  body: unknown,
  token: string | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<JsonResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let res: Response
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    return { status: null, body: {} }
  } finally {
    clearTimeout(timer)
  }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    // HTML error page / empty body
  }
  return { status: res.status, body: payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {} }
}

export type InviteCheckResult = 'valid' | 'invalid' | 'unavailable' | 'rateLimited'

/** POST /api/child-invite-check (no login). */
export async function checkChildInvite(code: string, fetchImpl: typeof fetch = fetch): Promise<InviteCheckResult> {
  const res = await postJson(CHILD_INVITE_CHECK_ENDPOINT, { code: normalizeChildCode(code) }, null, fetchImpl, 10_000)
  if (res.status === 200) return res.body.valid === true ? 'valid' : 'invalid'
  if (res.status === 429) return 'rateLimited'
  if (res.status === 400) return 'invalid'
  return 'unavailable'
}

export function inviteCheckMessage(result: InviteCheckResult): string | null {
  if (result === 'valid') return null
  if (result === 'invalid') return CODE_MISMATCH_MESSAGE
  if (result === 'rateLimited') return AGE_RATE_LIMITED_MESSAGE
  return AGE_CHECK_UNAVAILABLE_MESSAGE
}

export type ClaimResult =
  | { ok: true; householdId: string | null }
  | {
      ok: false
      code: string | null
      status: number | null
      accountDeleted: boolean
      /** Deleted: 'suspend_expired' when the 7-day suspension ran out. */
      reason?: string
      /** 409 age_suspended: the account is (now) suspended. */
      suspension?: AgeSuspension
    }

/**
 * POST /api/child-claim. Never throws. confirmDelete: true only after the explicit "코드가 없어요"
 * confirmation; without it the server never suspends / deletes an existing account (409 delete_confirm_required).
 * With it an existing account is suspended for 7 days (409 age_suspended), a brand-new one deleted (403).
 */
export async function postChildClaim(
  token: string,
  code: string | null,
  deleteIfInvalid: boolean,
  confirmDelete: boolean = false,
  fetchImpl: typeof fetch = fetch,
): Promise<ClaimResult> {
  const res = await postJson(
    CHILD_CLAIM_ENDPOINT,
    { code: code ? normalizeChildCode(code) : null, deleteIfInvalid, confirmDelete },
    token,
    fetchImpl,
  )
  if (res.status === 200 && res.body.ok === true) {
    return { ok: true, householdId: typeof res.body.householdId === 'string' ? res.body.householdId : null }
  }
  const errorCode = typeof res.body.code === 'string' ? res.body.code : null
  return {
    ok: false,
    code: errorCode,
    status: res.status === 200 ? 500 : res.status,
    accountDeleted: res.body.accountDeleted === true,
    ...(typeof res.body.reason === 'string' ? { reason: res.body.reason } : {}),
    ...(errorCode === 'age_suspended' ? { suspension: parseSuspensionBody(res.body) } : {}),
  }
}

/** A failed claim that deleted the account → why. */
export function deletionOf(result: Extract<ClaimResult, { ok: false }>): AgeDeletion {
  return result.reason === 'suspend_expired' ? 'expired' : 'blocked'
}

/** Failed claim → Korean message for the age-check screen. */
export function claimErrorMessage(result: Extract<ClaimResult, { ok: false }>): string {
  if (
    result.code === 'invalid_code' ||
    result.code === 'expired_code' ||
    result.code === 'child_invite_required' ||
    result.code === 'delete_confirm_required' ||
    result.code === 'age_suspended'
  ) {
    return CODE_MISMATCH_MESSAGE
  }
  if (result.status === 400) return CODE_MISMATCH_MESSAGE
  if (result.status === 429) return AGE_RATE_LIMITED_MESSAGE
  if (result.status === 401) return '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.'
  return AGE_CHECK_UNAVAILABLE_MESSAGE
}

// ---------------------------------------------------------------------------
// Post-login resolution

export type RpcCall = (fn: string, args?: Record<string, unknown>) => Promise<unknown>

export interface AgePrefill {
  answer: 'child'
  code: string
  error: string | null
}

export type AgeResolution =
  | { kind: 'ready'; info: AgeStatusInfo }
  /** Show the age-check screen (existing user, or a failed claim with the code prefilled). */
  | { kind: 'ask'; prefill: AgePrefill | null }
  /** Existing account suspended for 7 days: the suspension screen (prefill = a code answered at login). */
  | { kind: 'suspended'; suspension: AgeSuspension; prefill: AgePrefill | null }
  /** The server deleted the account (no valid invite code / suspension ran out): local cleanup + login notice. */
  | { kind: 'deleted'; reason: AgeDeletion }
  /** my_age_status (or the 14+ confirm) failed: let this launch pass, ask again next launch. */
  | { kind: 'pass' }

export interface ResolveDeps {
  rpc: RpcCall
  storage: KeyValueStorage
  now: number
  claim: (code: string | null, deleteIfInvalid: boolean, confirmDelete: boolean) => Promise<ClaimResult>
}

const FALLBACK_CHILD: AgeStatusInfo = { status: 'child', confirmedAt: null, canSelfConfirm: false, child: { aiConsent: false } }
const FALLBACK_ADULT: AgeStatusInfo = { status: 'adult', confirmedAt: null, canSelfConfirm: false, child: null }
const UNKNOWN_SUSPENSION: AgeSuspension = { deleteAfter: null, daysLeft: null }

async function readStatus(rpc: RpcCall, fallback: AgeStatusInfo): Promise<AgeStatusInfo> {
  try {
    const info = parseAgeStatus(await rpc('my_age_status'))
    return info && info.status !== 'unknown' ? info : fallback
  } catch {
    return fallback
  }
}

/** my_age_suspension() → the active suspension, or null (not suspended, malformed, failed, function missing). */
async function readSuspension(rpc: RpcCall, now: number): Promise<AgeSuspensionInfo | null> {
  try {
    const info = parseAgeSuspension(await rpc('my_age_suspension'), now)
    return info?.suspended ? info : null
  } catch {
    return null
  }
}

const suspensionOf = (info: AgeSuspension): AgeSuspension => ({ deleteAfter: info.deleteAfter, daysLeft: info.daysLeft })

/**
 * Post-login order (§3, AGE_SUSPENSION_PLAN §2-3): my_age_status → known: done / unknown: my_age_suspension,
 * then stored adult: confirm_age_14_plus (also lifts a suspension) / suspended + expired: child-claim
 * {code:null, deleteIfInvalid:true, confirmDelete:true} (the server deletes the account) / suspended:
 * the suspension screen / stored child: my_household → none: child-claim {code, deleteIfInvalid:true} /
 * in a 가계부 (or not known): ask with the code prefilled (the screen confirms the move first) / nothing
 * stored: ask. The automatic code claim never sends confirmDelete, so the server never suspends or deletes
 * an existing member here. The stored answer is removed once it has been used (kept when the server could
 * not be reached).
 */
export async function resolveAgeAfterLogin({ rpc, storage, now, claim }: ResolveDeps): Promise<AgeResolution> {
  const stored = readAgeGate(storage, now)
  let info: AgeStatusInfo | null
  try {
    info = parseAgeStatus(await rpc('my_age_status'))
  } catch {
    return { kind: 'pass' }
  }
  if (!info) return { kind: 'pass' }
  if (info.status !== 'unknown') {
    clearAgeGate(storage)
    return { kind: 'ready', info }
  }
  // No age record yet: an existing account may be suspended (a failed lookup counts as not suspended).
  const suspension = await readSuspension(rpc, now)

  if (stored?.answer === 'adult') {
    try {
      const confirmed = parseAgeStatus(await rpc('confirm_age_14_plus', { p_source: AGE_SOURCE }))
      clearAgeGate(storage)
      return { kind: 'ready', info: confirmed && confirmed.status !== 'unknown' ? confirmed : FALLBACK_ADULT }
    } catch {
      // Suspended: the 가계부 stays closed (the screen offers the 14+ answer again).
      return suspension ? { kind: 'suspended', suspension: suspensionOf(suspension), prefill: null } : { kind: 'pass' }
    }
  }

  if (suspension) {
    const prefill: AgePrefill | null = stored?.code ? { answer: 'child', code: stored.code, error: null } : null
    clearAgeGate(storage)
    if (!suspension.expired) return { kind: 'suspended', suspension: suspensionOf(suspension), prefill }
    // The 7 days ran out: a stored guardian code is tried first (a valid one restores the account as a child
    // account); otherwise the server deletes the account (or answers what it knows now).
    const result = await claim(stored?.code ?? null, true, true)
    if (result.ok) return { kind: 'ready', info: await readStatus(rpc, FALLBACK_CHILD) }
    if (result.accountDeleted) return { kind: 'deleted', reason: 'expired' }
    if (result.code === 'already_adult') return { kind: 'ready', info: await readStatus(rpc, FALLBACK_ADULT) }
    return { kind: 'suspended', suspension: result.suspension ?? suspensionOf(suspension), prefill }
  }

  if (!stored) return { kind: 'ask', prefill: null }
  if (!stored.code) {
    clearAgeGate(storage)
    return { kind: 'ask', prefill: null }
  }
  // Already in a 가계부 (an existing account): never claim (= move) or delete automatically.
  let inHousehold: boolean
  try {
    inHousehold = (await rpc('my_household')) != null
  } catch {
    inHousehold = true
  }
  if (inHousehold) {
    clearAgeGate(storage)
    return { kind: 'ask', prefill: { answer: 'child', code: stored.code, error: null } }
  }
  const result = await claim(stored.code, true, false)
  clearAgeGate(storage)
  if (result.ok) return { kind: 'ready', info: await readStatus(rpc, FALLBACK_CHILD) }
  if (result.accountDeleted) return { kind: 'deleted', reason: deletionOf(result) }
  if (result.code === 'already_adult') return { kind: 'ready', info: await readStatus(rpc, FALLBACK_ADULT) }
  const prefill: AgePrefill = { answer: 'child', code: stored.code, error: claimErrorMessage(result) }
  if (result.code === 'age_suspended') return { kind: 'suspended', suspension: result.suspension ?? UNKNOWN_SUSPENSION, prefill }
  return { kind: 'ask', prefill }
}

// ---------------------------------------------------------------------------
// Store

export type AgeGatePhase = 'idle' | 'checking' | 'ask' | 'suspended' | 'ready'

export interface AgeGateState {
  userId: string | null
  phase: AgeGatePhase
  /** While checking: hold the launch screen (no cached status, or a fresh login answer to process). */
  blocking: boolean
  /** null = not known (no answer yet, or the server could not be reached this launch). */
  status: AgeStatus | null
  canSelfConfirm: boolean
  child: ChildInfo | null
  prefill: AgePrefill | null
  /** Phase 'suspended': when the account is deleted (never cached). */
  suspension: AgeSuspension | null
}

/**
 * What start() lets the caller do: load the 가계부, wait for the age / suspension screen, or clean up a
 * deleted account ('deleted': no invite code, 'deletedExpired': the 7-day suspension ran out).
 */
export type AgeGateStart = 'continue' | 'stop' | 'deleted' | 'deletedExpired'

export type AgeGateAction = { ok: true } | { ok: false; message: string } | { ok: false; deleted: AgeDeletion }

export interface AgeGateDeps {
  rpc: RpcCall
  storage: KeyValueStorage
  getToken: () => Promise<string | null>
  fetchImpl?: typeof fetch
  now?: () => number
}

export interface AgeGateApi {
  store: StoreApi<AgeGateState>
  /** Session user set / cleared. A new user starts the resolution (see start()). */
  setUser(userId: string | null): void
  /** Runs the post-login resolution once per user. Same user again → the current outcome. */
  start(userId: string): Promise<AgeGateStart>
  /** Re-reads my_age_status in the background (never throws, keeps the last status on failure). */
  refresh(): Promise<void>
  /** Age screen / suspension screen: "만 14세 이상이에요" (also lifts a suspension). */
  confirmAdult(): Promise<AgeGateAction>
  /** Age screen / suspension screen: claim with a code (a wrong code never suspends or deletes). */
  claimCode(code: string): Promise<AgeGateAction>
  /** Age screen: "코드가 없어요" → confirmed → the server suspends an existing account / deletes a new one. */
  deleteWithoutCode(): Promise<AgeGateAction>
}

const idleState = (): AgeGateState => ({
  userId: null,
  phase: 'idle',
  blocking: false,
  status: null,
  canSelfConfirm: false,
  child: null,
  prefill: null,
  suspension: null,
})

export function createAgeGate({ rpc, storage, getToken, fetchImpl, now = Date.now }: AgeGateDeps): AgeGateApi {
  const store = createStore<AgeGateState>(idleState)
  let running: { userId: string; promise: Promise<AgeGateStart> } | null = null

  const claim = async (code: string | null, deleteIfInvalid: boolean, confirmDelete: boolean): Promise<ClaimResult> => {
    let token: string | null
    try {
      token = await getToken()
    } catch {
      token = null
    }
    if (!token) return { ok: false, code: 'unauthorized', status: 401, accountDeleted: false }
    return postChildClaim(token, code, deleteIfInvalid, confirmDelete, fetchImpl ?? fetch)
  }

  const applyInfo = (userId: string, info: AgeStatusInfo) => {
    if (store.getState().userId !== userId) return
    writeCachedAgeStatus(storage, userId, info)
    if (info.status === 'unknown') {
      store.setState({ phase: 'ask', blocking: false, status: 'unknown', canSelfConfirm: false, child: null, suspension: null })
      return
    }
    store.setState({
      phase: 'ready',
      blocking: false,
      status: info.status,
      canSelfConfirm: info.canSelfConfirm,
      child: info.child,
      prefill: null,
      suspension: null,
    })
  }

  const applySuspended = (userId: string, suspension: AgeSuspension, prefill: AgePrefill | null) => {
    if (store.getState().userId !== userId) return
    writeCachedAgeStatus(storage, userId, null)
    store.setState({ phase: 'suspended', blocking: false, status: 'unknown', canSelfConfirm: false, child: null, suspension, prefill })
  }

  const api: AgeGateApi = {
    store,
    setUser(userId) {
      const id = userId?.toLowerCase() ?? null
      if (id === store.getState().userId) return
      running = null
      store.setState({ ...idleState(), userId: id })
    },
    start(userIdRaw) {
      const userId = userIdRaw.toLowerCase()
      api.setUser(userId)
      if (running && running.userId === userId) return running.promise
      const state = store.getState()
      if (state.phase === 'ready') return Promise.resolve('continue')
      if (state.phase === 'ask' || state.phase === 'suspended') return Promise.resolve('stop')

      const hasFreshAnswer = readAgeGate(storage, now()) != null
      const cached = hasFreshAnswer ? null : readCachedAgeStatus(storage, userId)
      if (cached) {
        // Known on this device: the 가계부 loads right away, the server answer follows in the background.
        store.setState({
          phase: 'checking',
          blocking: false,
          status: cached.status,
          child: cached.child,
          canSelfConfirm: false,
        })
      } else {
        store.setState({ phase: 'checking', blocking: true })
      }

      const promise = (async (): Promise<AgeGateStart> => {
        const resolution = await resolveAgeAfterLogin({ rpc, storage, now: now(), claim })
        if (store.getState().userId !== userId) return 'stop'
        switch (resolution.kind) {
          case 'ready':
            applyInfo(userId, resolution.info)
            return 'continue'
          case 'ask':
            store.setState({ phase: 'ask', blocking: false, status: 'unknown', child: null, prefill: resolution.prefill, suspension: null })
            return 'stop'
          case 'suspended':
            applySuspended(userId, resolution.suspension, resolution.prefill)
            return 'stop'
          case 'deleted':
            writeCachedAgeStatus(storage, userId, null)
            return resolution.reason === 'expired' ? 'deletedExpired' : 'deleted'
          case 'pass':
            // Keep a cached status (if any); otherwise nothing is known this launch.
            store.setState({ phase: 'ready', blocking: false })
            return 'continue'
        }
      })()
      running = { userId, promise }
      return cached ? Promise.resolve('continue') : promise
    },
    async refresh() {
      const userId = store.getState().userId
      if (!userId) return
      try {
        const info = parseAgeStatus(await rpc('my_age_status'))
        if (info && info.status !== 'unknown') applyInfo(userId, info)
      } catch {
        // keep the last status
      }
    },
    async confirmAdult() {
      const userId = store.getState().userId
      if (!userId) return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
      try {
        const info = parseAgeStatus(await rpc('confirm_age_14_plus', { p_source: AGE_SOURCE }))
        applyInfo(userId, info && info.status !== 'unknown' ? info : FALLBACK_ADULT)
        return { ok: true }
      } catch {
        return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
      }
    },
    async claimCode(code) {
      const userId = store.getState().userId
      if (!userId) return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
      if (!isChildCodeComplete(code)) return { ok: false, message: CODE_MISMATCH_MESSAGE }
      const result = await claim(code, false, false)
      if (result.ok) {
        applyInfo(userId, await readStatus(rpc, FALLBACK_CHILD))
        return { ok: true }
      }
      if (result.accountDeleted) return { ok: false, deleted: deletionOf(result) }
      if (result.code === 'already_adult') {
        applyInfo(userId, await readStatus(rpc, FALLBACK_ADULT))
        return { ok: true }
      }
      return { ok: false, message: claimErrorMessage(result) }
    },
    async deleteWithoutCode() {
      const userId = store.getState().userId
      if (!userId) return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
      // The only request that sends confirmDelete:true (the screen asked first).
      const result = await claim(null, true, true)
      if (!result.ok && result.accountDeleted) {
        writeCachedAgeStatus(storage, userId, null)
        return { ok: false, deleted: deletionOf(result) }
      }
      if (!result.ok && result.code === 'age_suspended') {
        // Existing account: suspended for 7 days → the suspension screen.
        applySuspended(userId, result.suspension ?? UNKNOWN_SUSPENSION, null)
        return { ok: true }
      }
      if (!result.ok && result.code === 'already_adult') {
        applyInfo(userId, await readStatus(rpc, FALLBACK_ADULT))
        return { ok: true }
      }
      if (result.ok) {
        // Not expected without a code; follow whatever the server now says.
        applyInfo(userId, await readStatus(rpc, FALLBACK_CHILD))
        return { ok: true }
      }
      return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
    },
  }
  return api
}

async function supabaseRpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}

/** loadSuspendedMembership with the Supabase RPCs (the suspension screen passes my_household). */
export function suspendedMembership(lookup: () => Promise<{ members: readonly unknown[] } | null>): Promise<Membership> {
  return loadSuspendedMembership(supabaseRpc, lookup)
}

/** App-wide instance (Supabase RPCs, browser localStorage). */
export const ageGate: AgeGateApi = createAgeGate({
  rpc: supabaseRpc,
  storage: browserStorage(),
  getToken: async () => (await currentSession())?.access_token ?? null,
})

/** Selects from the age-gate store. Selectors must return stable values. */
export function useAgeGate<T>(selector: (state: AgeGateState) => T): T {
  return useStore(ageGate.store, selector)
}

/** The signed-in user is a child account (UI restrictions apply). */
export function useIsChild(): boolean {
  return useAgeGate((s) => s.status === 'child')
}

// ---------------------------------------------------------------------------
// Child intro notice (once per user on this device)

export const CHILD_INTRO_SEEN_PREFIX = 'mc.childIntroSeen.'

export function childIntroSeen(storage: KeyValueStorage, userId: string): boolean {
  try {
    return storage.getItem(CHILD_INTRO_SEEN_PREFIX + userId.toLowerCase()) === '1'
  } catch {
    return true
  }
}

export function markChildIntroSeen(storage: KeyValueStorage, userId: string): void {
  try {
    storage.setItem(CHILD_INTRO_SEEN_PREFIX + userId.toLowerCase(), '1')
  } catch {
    // best effort
  }
}
