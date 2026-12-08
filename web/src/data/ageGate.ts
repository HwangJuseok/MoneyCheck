// Age check (만 14세 이상 / 미만) before the 가계부 loads (docs/CHILD_CONSENT_PLAN.md §3).
// The login screen asks the question and stores the answer in localStorage `mc.ageGate` (30 min); after
// sign-in resolveAgeAfterLogin() reads my_age_status() and either confirms 14+, claims the child invite
// code (POST /api/child-claim), or asks again (App phase 'ageGate'). An RPC failure lets this launch pass
// (asked again next launch). The store keeps the status for UI restrictions (children cannot invite /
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
export const NO_CODE_LABEL = '코드가 없어요'
export const NO_CODE_CONFIRM_MESSAGE = '보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요.'
export const NO_CODE_OTHERS_REMAIN_NOTE = '가족 가계부는 그대로 남아요.'
export const NO_CODE_SOLE_MEMBER_NOTE = '혼자 쓰는 가계부라 가계부와 내역도 함께 지워져요.'
export const NO_CODE_UNKNOWN_MEMBER_NOTE = '혼자 쓰는 가계부라면 가계부와 내역도 함께 지워져요.'
export const NO_CODE_DELETE_LABEL = '내 계정 지우기'
export const CHILD_SIGNUP_BLOCKED_MESSAGE = '보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.'
export const CHILD_INTRO_MESSAGE =
  '보호자가 허락해서 가계부를 쓸 수 있어요. 내 이메일과 이름, 내가 적은 가계부 내용을 저장해요. 그만 쓰고 싶으면 보호자에게 말하거나 설정에서 계정을 지울 수 있어요.'
export const CHILD_AI_BY_GUARDIAN = 'AI 영수증 인식은 보호자가 정해요'
export const AGE_CHECK_UNAVAILABLE_MESSAGE = '지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.'
export const AGE_RATE_LIMITED_MESSAGE = '잠시 뒤에 다시 시도해 주세요.'

/**
 * "코드가 없어요" confirm text. soleMember: true = the only member of the 가계부 (it is deleted too), false =
 * other members remain, null = not known (not loaded yet or the lookup failed). hasHousehold false (known
 * to have no 가계부) → only the base sentence.
 */
export function noCodeConfirmMessage(soleMember: boolean | null, hasHousehold = true): string {
  if (!hasHousehold) return NO_CODE_CONFIRM_MESSAGE
  const note = soleMember === true ? NO_CODE_SOLE_MEMBER_NOTE : soleMember === false ? NO_CODE_OTHERS_REMAIN_NOTE : NO_CODE_UNKNOWN_MEMBER_NOTE
  return `${NO_CODE_CONFIRM_MESSAGE} ${note}`
}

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
  | { ok: false; code: string | null; status: number | null; accountDeleted: boolean }

/**
 * POST /api/child-claim. Never throws. confirmDelete: true only after the explicit "코드가 없어요" two-step
 * confirmation; without it the server never deletes a 가계부 member (409 delete_confirm_required).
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
  return {
    ok: false,
    code: typeof res.body.code === 'string' ? res.body.code : null,
    status: res.status === 200 ? 500 : res.status,
    accountDeleted: res.body.accountDeleted === true,
  }
}

/** Failed claim → Korean message for the age-check screen. */
export function claimErrorMessage(result: Extract<ClaimResult, { ok: false }>): string {
  if (
    result.code === 'invalid_code' ||
    result.code === 'expired_code' ||
    result.code === 'child_invite_required' ||
    result.code === 'delete_confirm_required'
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
  /** The server deleted the account (no valid invite code): local cleanup + login notice. */
  | { kind: 'deleted' }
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

async function readStatus(rpc: RpcCall, fallback: AgeStatusInfo): Promise<AgeStatusInfo> {
  try {
    const info = parseAgeStatus(await rpc('my_age_status'))
    return info && info.status !== 'unknown' ? info : fallback
  } catch {
    return fallback
  }
}

/**
 * Post-login order (§3): my_age_status → known: done / unknown + stored adult: confirm_age_14_plus /
 * unknown + stored child: my_household → none: child-claim {code, deleteIfInvalid:true} / in a 가계부 (or
 * not known): ask with the code prefilled (the screen confirms the move first) / unknown + nothing stored: ask.
 * The automatic claim never sends confirmDelete, so the server never deletes an existing member here.
 * The stored answer is removed once it has been used (kept when the server could not be reached).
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
  if (!stored) return { kind: 'ask', prefill: null }

  if (stored.answer === 'adult') {
    try {
      const confirmed = parseAgeStatus(await rpc('confirm_age_14_plus', { p_source: AGE_SOURCE }))
      clearAgeGate(storage)
      return { kind: 'ready', info: confirmed && confirmed.status !== 'unknown' ? confirmed : FALLBACK_ADULT }
    } catch {
      return { kind: 'pass' }
    }
  }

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
  if (result.accountDeleted) return { kind: 'deleted' }
  if (result.code === 'already_adult') return { kind: 'ready', info: await readStatus(rpc, FALLBACK_ADULT) }
  return { kind: 'ask', prefill: { answer: 'child', code: stored.code, error: claimErrorMessage(result) } }
}

// ---------------------------------------------------------------------------
// Store

export type AgeGatePhase = 'idle' | 'checking' | 'ask' | 'ready'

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
}

/** What start() lets the caller do: load the 가계부, wait for the age screen, or clean up a deleted account. */
export type AgeGateStart = 'continue' | 'stop' | 'deleted'

export type AgeGateAction = { ok: true } | { ok: false; message: string } | { ok: false; deleted: true }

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
  /** Age screen: "네, 만 14세 이상이에요". */
  confirmAdult(): Promise<AgeGateAction>
  /** Age screen: claim with a code (a wrong code never deletes the account). */
  claimCode(code: string): Promise<AgeGateAction>
  /** Age screen: "코드가 없어요" → confirmed twice → the server deletes the account. */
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
      store.setState({ phase: 'ask', blocking: false, status: 'unknown', canSelfConfirm: false, child: null })
      return
    }
    store.setState({
      phase: 'ready',
      blocking: false,
      status: info.status,
      canSelfConfirm: info.canSelfConfirm,
      child: info.child,
      prefill: null,
    })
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
      if (state.phase === 'ask') return Promise.resolve('stop')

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
            store.setState({ phase: 'ask', blocking: false, status: 'unknown', child: null, prefill: resolution.prefill })
            return 'stop'
          case 'deleted':
            writeCachedAgeStatus(storage, userId, null)
            return 'deleted'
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
      if (result.accountDeleted) return { ok: false, deleted: true }
      if (result.code === 'already_adult') {
        applyInfo(userId, await readStatus(rpc, FALLBACK_ADULT))
        return { ok: true }
      }
      return { ok: false, message: claimErrorMessage(result) }
    },
    async deleteWithoutCode() {
      const userId = store.getState().userId
      if (!userId) return { ok: false, message: AGE_CHECK_UNAVAILABLE_MESSAGE }
      // The only request that sends confirmDelete:true (the screen asked twice).
      const result = await claim(null, true, true)
      if (!result.ok && result.accountDeleted) {
        writeCachedAgeStatus(storage, userId, null)
        return { ok: false, deleted: true }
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
