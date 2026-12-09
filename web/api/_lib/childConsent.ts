// Guardian consent for children under 14 (docs/CHILD_CONSENT_PLAN.md §2). Handlers for
//   POST /api/child-invite-check     {code}                       no auth, per-IP limit
//   POST /api/child-claim            {code|null, deleteIfInvalid, confirmDelete?} Bearer (the child's new account)
//   POST /api/child-consent          {action: request|resend|end} Bearer (the guardian)
//   POST /api/child-consent-confirm  {token}                      no auth (link in the guardian's e-mail), per-IP limit
// The SQL side is supabase/migrations/0005_child_consent.sql (service_role RPCs mc_child_*), and for the
// child-claim no-code path 0007_age_suspension.sql (mc_age_suspend / mc_suspended_purge, 7-day suspension).
// Logs carry only short codes: never tokens, e-mail addresses, keys or database messages.
// The confirm token goes to the guardian by e-mail only; the database sees its sha256 hex.

import { createHash, randomBytes } from 'node:crypto'
import { DELETE_CREATED_ROWS, OWNER_DELETES_HOUSEHOLD } from './accountConfig.js'
import { maskEmail, type Notifier, type NotifyResult } from './notifier.js'
import { bearerToken, json, type RateLimiter } from './ocrCore.js'
import { purgeSuspendedAccount } from './suspendPurge.js'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The text the guardian types to withdraw consent (compared after trim). */
export const CHILD_END_CONFIRM_PHRASE = '자녀 계정 삭제'
/** The confirm link and the invite code are valid for this many days (set by the SQL functions). */
export const CONFIRM_VALID_DAYS = 7
export const NOTIFICATION_TEMPLATE_VERSION = 1
export const DEFAULT_APP_BASE_URL = 'https://mnck.vercel.app'
/** Per-instance limits: per IP for the unauthenticated endpoints, per user for the others. */
export const CHILD_RATE_LIMIT = { requests: 10, windowMs: 10 * 60 * 1000 }
/** 만 14세 = 168 months; with only the birth month known, a child counts as under 14 through that month. */
const UNDER_14_MONTHS = 14 * 12
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

export type NotificationKind = 'guardian_consent_confirm' | 'guardian_consent_done' | 'guardian_consent_withdrawn'

// ---------------------------------------------------------------------------
// Dependencies
// ---------------------------------------------------------------------------

type RpcResult = PromiseLike<{ data: unknown; error: unknown }>

/** The part of the service-role Supabase client these handlers need (lets tests pass a fake). */
export interface ChildAdminClient {
  rpc(fn: string, args: Record<string, unknown>): RpcResult
  from(table: string): { select(columns: string): { eq(column: string, value: string): { maybeSingle(): RpcResult } } }
  auth: {
    admin: {
      deleteUser(id: string): PromiseLike<{ error: unknown }>
      getUserById(id: string): PromiseLike<{ data: { user: { email?: string | null } | null } | null; error: unknown }>
    }
  }
}

export interface ChildUser {
  id: string
  email: string | null
  /** user_metadata.full_name (or name), used as the child's display name. */
  fullName: string | null
}

interface ServiceDeps {
  /** Service-role client; null when SUPABASE_SECRET_KEY / URL are missing → 503. A throw counts as null. */
  getServiceClient(): ChildAdminClient | null
  rateLimiter: RateLimiter
}

interface AuthDeps extends ServiceDeps {
  /** The user for a Supabase access token, or null when it is invalid. A throw → 503 auth_unavailable. */
  verifyUser(token: string): Promise<ChildUser | null>
}

export type InviteCheckDeps = ServiceDeps

export type ClaimDeps = AuthDeps

export interface ConsentDeps extends AuthDeps {
  notifier: Notifier
  appBaseUrl: string
  now?: () => number
  newToken?: () => string
  hashToken?: (token: string) => string
}

export interface ConfirmDeps extends ServiceDeps {
  notifier: Notifier
  appBaseUrl: string
  hashToken?: (token: string) => string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** 32 random bytes, base64url (43 characters). */
export function newConfirmToken(): string {
  return randomBytes(32).toString('base64url')
}

/** sha256 hex of the token: the only form stored in or sent to the database. */
export function hashConfirmToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/** APP_BASE_URL without a trailing slash; the default when it is missing or not http(s). */
export function normalizeBaseUrl(value: string | undefined): string {
  const v = value?.trim() ?? ''
  if (!/^https?:\/\/[^\s]+$/i.test(v)) return DEFAULT_APP_BASE_URL
  return v.replace(/\/+$/, '')
}

export function guardianConfirmUrl(appBaseUrl: string, token: string): string {
  return `${appBaseUrl}/guardian-confirm?token=${encodeURIComponent(token)}`
}

/** First address of x-forwarded-for (set by Vercel), else x-real-ip, else 'unknown'. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded.slice(0, 64)
  const real = request.headers.get('x-real-ip')?.trim()
  return real ? real.slice(0, 64) : 'unknown'
}

const kstMonthIndex = (nowMs: number) => {
  const d = new Date(nowMs + KST_OFFSET_MS)
  return d.getUTCFullYear() * 12 + d.getUTCMonth()
}

/**
 * 'YYYY-MM' of a child against the current month in KST.
 * invalid: not YYYY-MM (or before 1900) / future: after this month / not_under_14: past the month the
 * child turned 14 / ok.
 */
export function checkBirthYm(value: unknown, nowMs: number): 'invalid' | 'future' | 'not_under_14' | 'ok' {
  if (typeof value !== 'string') return 'invalid'
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value)
  if (!m) return 'invalid'
  const year = Number(m[1])
  if (year < 1900) return 'invalid'
  const birth = year * 12 + Number(m[2]) - 1
  const now = kstMonthIndex(nowMs)
  if (birth > now) return 'future'
  if (now > birth + UNDER_14_MONTHS) return 'not_under_14'
  return 'ok'
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Loose pre-check only; mc_child_normalize_code (0005) strips spaces / hyphens and upper-cases. */
const CODE = /^[A-Za-z0-9 -]{1,40}$/
const TOKEN = /^[A-Za-z0-9_-]{20,128}$/

/** Only the PostgREST / Postgres / auth error code, never the message (for logs). */
export function errorCode(error: unknown): string {
  const code = isRecord(error) && (typeof error.code === 'string' || typeof error.code === 'number') ? String(error.code) : ''
  return /^[A-Za-z0-9_]{1,32}$/.test(code) ? code : 'unknown'
}

/**
 * The code our SQL functions raise ("raise exception 'not_found'" or 'not_found: detail'), used only to
 * pick a response from a fixed list. The message itself is never logged or returned.
 */
export function raisedCode(error: unknown): string | null {
  const message = isRecord(error) && typeof error.message === 'string' ? error.message : ''
  const m = /^([a-z][a-z0-9_]{0,39})(?::|$)/.exec(message.trim())
  return m ? m[1] : null
}

/** PGRST202 = the function does not exist (0005 not applied yet). */
const isMissingFunction = (error: unknown) => isRecord(error) && error.code === 'PGRST202'

const errorBody = (status: number, message: string, code: string, extra: Record<string, unknown> = {}) => json(status, { error: message, code, ...extra })

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: COMMON.method, code: 'method_not_allowed' }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'POST' },
  })
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json()
    return isRecord(body) ? body : null
  } catch {
    return null
  }
}

function serviceClient(deps: ServiceDeps): ChildAdminClient | null {
  try {
    return deps.getServiceClient()
  } catch {
    return null
  }
}

type AuthOutcome = { ok: true; user: ChildUser } | { ok: false; response: Response }

async function authenticate(request: Request, deps: AuthDeps, tag: string): Promise<AuthOutcome> {
  const token = bearerToken(request.headers.get('authorization'))
  if (!token) return { ok: false, response: errorBody(401, COMMON.unauthorized, 'unauthorized') }
  let user: ChildUser | null
  try {
    user = await deps.verifyUser(token)
  } catch {
    console.warn(`[${tag}] auth check failed`)
    return { ok: false, response: errorBody(503, COMMON.authUnavailable, 'auth_unavailable') }
  }
  if (!user) return { ok: false, response: errorBody(401, COMMON.expired, 'unauthorized') }
  return { ok: true, user }
}

/** is_14_plus of the user's age row: true / false, null when there is no row. Throws on a lookup error. */
async function ageRow(client: ChildAdminClient, userId: string): Promise<boolean | null> {
  const { data, error } = await client.from('user_age_checks').select('is_14_plus').eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`age lookup failed (${errorCode(error)})`)
  if (!isRecord(data)) return null
  if (typeof data.is_14_plus !== 'boolean') throw new Error('age lookup returned an unexpected shape')
  return data.is_14_plus
}

/**
 * The same cleanup as account deletion (accountDelete.ts): mc_delete_account_data with the account
 * policy constants, then auth.admin.deleteUser. Returns false on any failure (only codes are logged).
 */
async function deleteAccount(client: ChildAdminClient, userId: string, tag: string): Promise<boolean> {
  try {
    const { error } = await client.rpc('mc_delete_account_data', {
      p_user_id: userId,
      p_owner_deletes_household: OWNER_DELETES_HOUSEHOLD,
      p_delete_created_rows: DELETE_CREATED_ROWS,
    })
    if (error) {
      console.warn(`[${tag}] mc_delete_account_data failed`, errorCode(error))
      return false
    }
  } catch {
    console.warn(`[${tag}] mc_delete_account_data threw`)
    return false
  }
  try {
    const { error } = await client.auth.admin.deleteUser(userId)
    if (error) {
      console.warn(`[${tag}] deleteUser failed`, errorCode(error))
      return false
    }
  } catch {
    console.warn(`[${tag}] deleteUser threw`)
    return false
  }
  return true
}

interface NotifyArgs {
  kind: NotificationKind
  userId: string
  linkId: string | null
  /** null → nothing is sent (logged as failed / no_email). */
  to: string | null
  subject: string
  text: string
}

/** Sends one e-mail and writes one notification_log row. Never throws; a failed log row is only warned about. */
async function notifyAndLog(client: ChildAdminClient, notifier: Notifier, args: NotifyArgs, tag: string): Promise<NotifyResult> {
  let result: NotifyResult
  if (!args.to) {
    result = { status: 'failed', provider: 'none', errorCode: 'no_email' }
  } else {
    try {
      result = await notifier.send({ to: args.to, subject: args.subject, text: args.text })
    } catch {
      result = { status: 'failed', provider: 'none', errorCode: 'notifier_threw' }
    }
  }
  if (result.status === 'failed') console.warn(`[${tag}] ${args.kind} not sent`, result.errorCode ?? 'unknown')
  try {
    const { error } = await client.rpc('mc_notification_log', {
      p_kind: args.kind,
      p_user_id: args.userId,
      p_link_id: args.linkId,
      p_to_masked: args.to ? maskEmail(args.to) : null,
      p_provider: result.provider,
      p_status: result.status,
      p_error_code: result.errorCode ?? null,
      p_template_version: NOTIFICATION_TEMPLATE_VERSION,
    })
    if (error) console.warn(`[${tag}] mc_notification_log failed`, errorCode(error))
  } catch {
    console.warn(`[${tag}] mc_notification_log threw`)
  }
  return result
}

// ---------------------------------------------------------------------------
// E-mail text (template version 1)
// ---------------------------------------------------------------------------

const SETTINGS_PATH = 'MoneyCheck 설정 → 계정 및 가족 공유 → 자녀 계정'

/** aiConsent null: not known here (resend) → the text points to the settings screen. */
export function consentConfirmEmail(link: string, aiConsent: boolean | null): { subject: string; text: string } {
  const ai =
    aiConsent === true
      ? '동의함 — 자녀가 고른 영수증 사진을 Anthropic(미국)의 Claude AI로 보내 내역을 읽어요. Anthropic은 학습에 쓰지 않고 안전 점검을 위해 최대 30일 보관한 뒤 지우며, MoneyCheck 서버는 사진을 저장하지 않아요.'
      : aiConsent === false
        ? '동의하지 않음 — 자녀는 AI 영수증 인식을 쓸 수 없어요.'
        : '동의 화면에서 고른 대로 적용돼요. 언제든 바꿀 수 있어요.'
  return {
    subject: '[MoneyCheck] 자녀 개인정보 수집·이용 동의를 확인해 주세요',
    text: [
      '안녕하세요. MoneyCheck입니다.',
      '',
      '보호자(법정대리인)께서 MoneyCheck에서 만 14세 미만 자녀의 가입에 동의하셨어요.',
      '아래 내용을 확인한 뒤 링크를 눌러야 동의가 끝나고 자녀 초대 코드가 만들어져요.',
      '',
      `동의 확인 링크 (${CONFIRM_VALID_DAYS}일 동안 쓸 수 있어요)`,
      link,
      '',
      '[동의 내용]',
      '- 목적: 자녀가 가족 가계부를 함께 쓰도록 로그인하고 가계부 기록을 저장·공유해요.',
      '- 수집 항목: 자녀의 이메일 주소, 이름(로그인 계정에 등록된 이름), 태어난 해와 달, 자녀가 가계부에 적은 내용. 같은 가계부를 쓰는 가족은 자녀의 이름과 기록을 볼 수 있어요.',
      '- 보유 기간: 동의를 철회하거나 자녀 계정을 지울 때까지. 철회하면 자녀 계정과 이메일·이름을 바로 지워요. 자녀가 가족 가계부에 적은 내역은 가족의 가계부에 남아요.',
      `- AI 영수증 인식(선택): ${ai}`,
      `- 철회 방법: ${SETTINGS_PATH}에서 "동의 철회 및 자녀 계정 삭제"를 누르면 돼요. AI 영수증 인식 동의만 따로 끌 수도 있어요.`,
      '',
      '동의하지 않을 수 있어요. 동의하지 않으면 자녀는 MoneyCheck에 가입할 수 없어요.',
      '직접 요청하지 않았다면 이 메일을 무시해 주세요. 링크를 누르지 않으면 자녀 계정은 만들어지지 않아요.',
    ].join('\n'),
  }
}

export function consentDoneEmail(appBaseUrl: string): { subject: string; text: string } {
  return {
    subject: '[MoneyCheck] 자녀 가입 동의가 확인됐어요',
    text: [
      '안녕하세요. MoneyCheck입니다.',
      '',
      '자녀의 개인정보 수집·이용 동의가 확인됐어요.',
      `${SETTINGS_PATH}에서 초대 코드를 확인해 자녀에게 알려 주세요. 초대 코드는 ${CONFIRM_VALID_DAYS}일 동안 한 번만 쓸 수 있어요.`,
      appBaseUrl,
      '',
      `동의를 철회하려면 같은 화면에서 "동의 철회 및 자녀 계정 삭제"를 누르세요. 철회하면 자녀 계정을 바로 지워요.`,
      '직접 동의하지 않았다면 위 방법으로 바로 철회해 주세요.',
    ].join('\n'),
  }
}

export function consentWithdrawnEmail(childDeleted: boolean): { subject: string; text: string } {
  return {
    subject: '[MoneyCheck] 자녀 가입 동의를 철회했어요',
    text: [
      '안녕하세요. MoneyCheck입니다.',
      '',
      '자녀의 개인정보 수집·이용 동의를 철회했어요.',
      childDeleted
        ? '자녀 계정과 자녀의 이메일·이름을 지웠어요. 자녀가 가족 가계부에 적은 내역은 가족의 가계부에 남아 있어요.'
        : '자녀가 아직 가입하지 않아 지울 계정은 없었어요. 이미 받은 초대 코드나 확인 링크도 더는 쓸 수 없어요.',
      '',
      '직접 철회하지 않았다면 MoneyCheck 계정 보안을 확인해 주세요.',
    ].join('\n'),
  }
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

const COMMON = {
  method: 'POST만 지원해요.',
  unauthorized: '로그인이 필요해요.',
  expired: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  authUnavailable: '로그인 확인에 실패했어요. 잠시 후 다시 시도해 주세요.',
  badRequest: '요청 형식이 올바르지 않아요.',
  rateLimited: '잠시 후 다시 시도해 주세요.',
}

const MESSAGES = {
  checkUnavailable: '지금은 코드를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  invalidCode: '코드가 맞지 않아요. 보호자에게 다시 물어봐 주세요.',
  expiredCode: '코드의 사용 기간이 지났어요. 보호자에게 새 코드를 받아 주세요.',
  childInviteRequired: '보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요.',
  alreadyAdult: '만 14세 이상으로 확인된 계정이에요. 자녀 초대 코드는 쓸 수 없어요.',
  claimUnavailable: '지금은 가입을 마칠 수 없어요. 잠시 후 다시 시도해 주세요.',
  claimFailed: '가입을 마치지 못했어요. 다시 시도해 주세요.',
  deleteConfirmRequired: '계정을 지우기 전에 한 번 더 확인해 주세요.',
  ageSuspended: '나이 확인이 필요해서 가계부를 7일 동안 멈췄어요. 그 안에 나이를 다시 고르거나 보호자 초대 코드를 넣어 주세요.',
  birthYm: '자녀가 태어난 해와 달을 확인해 주세요.',
  notUnder14: '만 14세 미만 자녀만 보호자 동의로 가입할 수 있어요.',
  guardianCheck: '자녀의 법정대리인인지 확인해 주세요.',
  confirmMismatch: '확인 문구가 맞지 않아요.',
  ageCheckRequired: '만 14세 이상인지 먼저 확인해 주세요.',
  notMember: '가계부에 참여한 뒤에 자녀를 초대할 수 있어요.',
  notFound: '자녀 정보를 찾을 수 없어요.',
  tooManyChildren: '자녀 계정은 5명까지 만들 수 있어요.',
  consentUnavailable: '지금은 보호자 동의를 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
  consentFailed: '보호자 동의를 처리하지 못했어요. 다시 시도해 주세요.',
  invalidToken: '확인 링크가 맞지 않거나 이미 사용됐어요. 설정의 자녀 계정에서 상태를 확인해 주세요.',
  expiredToken: `확인 링크의 사용 기간(${CONFIRM_VALID_DAYS}일)이 지났어요. 설정의 자녀 계정에서 확인 메일을 다시 보내 주세요.`,
  confirmUnavailable: '지금은 동의를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.',
  confirmFailed: '동의를 확인하지 못했어요. 다시 시도해 주세요.',
}

/** Exceptions of mc_child_consent_request / _retoken / mc_child_end → response. Anything else → 500. */
const CONSENT_RPC_ERRORS: Record<string, [number, string, string]> = {
  age_check_required: [403, MESSAGES.ageCheckRequired, 'age_check_required'],
  not_member: [403, MESSAGES.notMember, 'not_member'],
  not_under_14: [400, MESSAGES.notUnder14, 'not_under_14'],
  invalid_birth_ym: [400, MESSAGES.birthYm, 'bad_request'],
  too_many_children: [409, MESSAGES.tooManyChildren, 'too_many_children'],
  not_found: [404, MESSAGES.notFound, 'not_found'],
}

function consentRpcError(error: unknown, fn: string): Response {
  const raised = raisedCode(error)
  const mapped = raised ? CONSENT_RPC_ERRORS[raised] : undefined
  if (mapped) return errorBody(mapped[0], mapped[1], mapped[2])
  console.warn(`[child-consent] ${fn} failed`, errorCode(error))
  if (isMissingFunction(error)) return errorBody(503, MESSAGES.consentUnavailable, 'consent_unavailable')
  return errorBody(500, MESSAGES.consentFailed, 'consent_failed', { retryable: true })
}

// ---------------------------------------------------------------------------
// POST /api/child-invite-check
// ---------------------------------------------------------------------------

export function createInviteCheckHandler(deps: InviteCheckDeps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') return methodNotAllowed()
    if (!deps.rateLimiter.hit(clientIp(request))) return errorBody(429, COMMON.rateLimited, 'rate_limited')
    const body = await readBody(request)
    if (!body || typeof body.code !== 'string') return errorBody(400, COMMON.badRequest, 'bad_request')
    const code = body.code.trim()
    if (!CODE.test(code)) return json(200, { valid: false })

    const client = serviceClient(deps)
    if (!client) {
      console.warn('[child-invite-check] service client is not configured')
      return errorBody(503, MESSAGES.checkUnavailable, 'check_unavailable')
    }
    try {
      const { data, error } = await client.rpc('mc_child_invite_check', { p_code: code })
      if (error) {
        console.warn('[child-invite-check] mc_child_invite_check failed', errorCode(error))
        return errorBody(503, MESSAGES.checkUnavailable, 'check_unavailable')
      }
      return json(200, { valid: isRecord(data) && data.valid === true })
    } catch {
      console.warn('[child-invite-check] mc_child_invite_check threw')
      return errorBody(503, MESSAGES.checkUnavailable, 'check_unavailable')
    }
  }
}

// ---------------------------------------------------------------------------
// POST /api/child-claim
// ---------------------------------------------------------------------------

export function createChildClaimHandler(deps: ClaimDeps): (request: Request) => Promise<Response> {
  const failed = () => errorBody(500, MESSAGES.claimFailed, 'claim_failed', { retryable: true })

  return async (request) => {
    if (request.method !== 'POST') return methodNotAllowed()
    const auth = await authenticate(request, deps, 'child-claim')
    if (!auth.ok) return auth.response
    const { user } = auth

    const body = await readBody(request)
    if (!body) return errorBody(400, COMMON.badRequest, 'bad_request')
    const rawCode = body.code === undefined ? null : body.code
    const deleteIfInvalid = body.deleteIfInvalid === undefined ? false : body.deleteIfInvalid
    const confirmDelete = body.confirmDelete === undefined ? false : body.confirmDelete
    if (
      (rawCode !== null && typeof rawCode !== 'string') ||
      typeof deleteIfInvalid !== 'boolean' ||
      typeof confirmDelete !== 'boolean'
    ) {
      return errorBody(400, COMMON.badRequest, 'bad_request')
    }

    if (!deps.rateLimiter.hit(user.id)) return errorBody(429, COMMON.rateLimited, 'rate_limited')

    const client = serviceClient(deps)
    if (!client) {
      console.warn('[child-claim] service client is not configured')
      return errorBody(503, MESSAGES.claimUnavailable, 'claim_unavailable')
    }

    let expired = false
    const code = rawCode?.trim() ?? ''
    if (code !== '' && CODE.test(code)) {
      try {
        const { data, error } = await client.rpc('mc_child_claim', {
          p_user_id: user.id,
          p_code: code,
          p_email: user.email,
          p_display_name: user.fullName,
        })
        if (error) {
          console.warn('[child-claim] mc_child_claim failed', errorCode(error))
          return isMissingFunction(error) ? errorBody(503, MESSAGES.claimUnavailable, 'claim_unavailable') : failed()
        }
        if (isRecord(data) && data.ok === true) {
          return json(200, { ok: true, householdId: typeof data.household_id === 'string' ? data.household_id : null })
        }
        const result = isRecord(data) && data.ok === false ? data.code : undefined
        if (result === 'already_adult') return errorBody(409, MESSAGES.alreadyAdult, 'already_adult')
        if (result === 'expired_code') expired = true
        else if (result !== 'invalid_code') {
          console.warn('[child-claim] mc_child_claim returned an unexpected shape')
          return failed()
        }
      } catch {
        console.warn('[child-claim] mc_child_claim threw')
        return failed()
      }
    }

    // No valid code from here on.
    if (!deleteIfInvalid) {
      return errorBody(400, expired ? MESSAGES.expiredCode : MESSAGES.invalidCode, 'invalid_code', expired ? { expired: true } : {})
    }

    // Deletion / suspension path (docs/AGE_SUSPENSION_PLAN.md §2-2). mc_age_suspend (0007) decides under a
    // per-user lock: a 14+ account and an existing child account are never touched; an existing account
    // (가계부 member or creator, or has records) is suspended for 7 days after the explicit "코드가 없어요"
    // confirmation (confirmDelete:true); only a brand-new account (not_existing) is deleted right away.
    // Any RPC error (including a missing 0007) deletes nothing.
    let suspend: Record<string, unknown>
    try {
      const { data, error } = await client.rpc('mc_age_suspend', {
        p_user_id: user.id,
        p_confirm: confirmDelete === true,
        p_source: 'child_claim',
      })
      if (error) {
        console.warn('[child-claim] mc_age_suspend failed', errorCode(error))
        return isMissingFunction(error) ? errorBody(503, MESSAGES.claimUnavailable, 'claim_unavailable') : failed()
      }
      if (!isRecord(data)) {
        console.warn('[child-claim] mc_age_suspend returned an unexpected shape')
        return failed()
      }
      suspend = data
    } catch {
      console.warn('[child-claim] mc_age_suspend threw')
      return failed()
    }

    const invalidCode = () => errorBody(400, expired ? MESSAGES.expiredCode : MESSAGES.invalidCode, 'invalid_code', expired ? { expired: true } : {})
    switch (suspend.result) {
      case 'already_adult':
        return errorBody(409, MESSAGES.alreadyAdult, 'already_adult')
      case 'child':
        return invalidCode()
      case 'confirm_required':
        return errorBody(409, MESSAGES.deleteConfirmRequired, 'delete_confirm_required')
      case 'suspended':
        return errorBody(409, MESSAGES.ageSuspended, 'age_suspended', {
          suspended: true,
          deleteAfter: typeof suspend.delete_after === 'string' ? suspend.delete_after : null,
          daysLeft: typeof suspend.days_left === 'number' && Number.isFinite(suspend.days_left) ? suspend.days_left : null,
        })
      case 'expired': {
        const outcome = await purgeSuspendedAccount(client, user.id, 'child-claim')
        if (outcome.status === 'deleted') {
          return errorBody(403, MESSAGES.childInviteRequired, 'child_invite_required', { accountDeleted: true, reason: 'suspend_expired' })
        }
        if (outcome.status === 'unavailable') return errorBody(503, MESSAGES.claimUnavailable, 'claim_unavailable')
        if (outcome.status === 'kept' && outcome.reason === 'adult') return errorBody(409, MESSAGES.alreadyAdult, 'already_adult')
        if (outcome.status === 'kept' && outcome.reason === 'child') return invalidCode()
        if (outcome.status === 'kept') console.warn('[child-claim] mc_suspended_purge kept the account', outcome.reason)
        return failed()
      }
      case 'not_existing': {
        // mc_age_suspend's lock is released by now: re-read the age row so a 14+ answer given on another
        // device in the meantime wins (narrows the gap; does not close it completely).
        try {
          if ((await ageRow(client, user.id)) === true) return errorBody(409, MESSAGES.alreadyAdult, 'already_adult')
        } catch {
          console.warn('[child-claim] age re-check before delete failed')
          return failed()
        }
        if (!(await deleteAccount(client, user.id, 'child-claim'))) return failed()
        return errorBody(403, MESSAGES.childInviteRequired, 'child_invite_required', { accountDeleted: true })
      }
      default:
        console.warn('[child-claim] mc_age_suspend returned an unexpected result')
        return failed()
    }
  }
}

// ---------------------------------------------------------------------------
// POST /api/child-consent
// ---------------------------------------------------------------------------

export function createChildConsentHandler(deps: ConsentDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? Date.now
  const newToken = deps.newToken ?? newConfirmToken
  const hashToken = deps.hashToken ?? hashConfirmToken
  const badRequest = (message = COMMON.badRequest) => errorBody(400, message, 'bad_request')

  return async (request) => {
    if (request.method !== 'POST') return methodNotAllowed()
    const auth = await authenticate(request, deps, 'child-consent')
    if (!auth.ok) return auth.response
    const { user } = auth

    const body = await readBody(request)
    if (!body) return badRequest()
    const action = body.action

    // Validate before touching the database.
    let consentInput: { birthYm: string; aiConsent: boolean; consentVersion: number; source: string | null } | null = null
    if (action === 'request') {
      if (body.isGuardian !== true) return errorBody(400, MESSAGES.guardianCheck, 'guardian_check_required')
      const birth = checkBirthYm(body.birthYm, now())
      if (birth === 'invalid' || birth === 'future') return badRequest(MESSAGES.birthYm)
      if (birth === 'not_under_14') return errorBody(400, MESSAGES.notUnder14, 'not_under_14')
      const { aiConsent, consentVersion } = body
      const source = body.source === undefined ? null : body.source
      if (typeof aiConsent !== 'boolean') return badRequest()
      if (typeof consentVersion !== 'number' || !Number.isInteger(consentVersion) || consentVersion < 1 || consentVersion > 1000) return badRequest()
      if (source !== null && (typeof source !== 'string' || source.length > 20)) return badRequest()
      consentInput = { birthYm: body.birthYm as string, aiConsent, consentVersion, source }
    } else if (action === 'resend' || action === 'end') {
      if (typeof body.linkId !== 'string' || !UUID.test(body.linkId)) return badRequest()
      if (action === 'end' && (typeof body.confirm !== 'string' || body.confirm.trim() !== CHILD_END_CONFIRM_PHRASE)) {
        return errorBody(400, MESSAGES.confirmMismatch, 'confirm_mismatch')
      }
    } else {
      return badRequest()
    }

    if (!deps.rateLimiter.hit(user.id)) return errorBody(429, COMMON.rateLimited, 'rate_limited')

    const client = serviceClient(deps)
    if (!client) {
      console.warn('[child-consent] service client is not configured')
      return errorBody(503, MESSAGES.consentUnavailable, 'consent_unavailable')
    }
    const failed = () => errorBody(500, MESSAGES.consentFailed, 'consent_failed', { retryable: true })

    // request / resend: new token → RPC with its hash → e-mail with the raw token → log.
    if (consentInput || action === 'resend') {
      const token = newToken()
      const tokenHash = hashToken(token)
      let linkId: string
      let aiConsent: boolean | null
      const fn = consentInput ? 'mc_child_consent_request' : 'mc_child_consent_retoken'
      try {
        const { data, error } = consentInput
          ? await client.rpc(fn, {
              p_guardian_id: user.id,
              p_birth_ym: consentInput.birthYm,
              p_ai_consent: consentInput.aiConsent,
              p_consent_version: consentInput.consentVersion,
              p_token_hash: tokenHash,
              p_source: consentInput.source,
            })
          : await client.rpc(fn, { p_guardian_id: user.id, p_link_id: body.linkId, p_token_hash: tokenHash })
        if (error) return consentRpcError(error, fn)
        if (consentInput) {
          if (!isRecord(data) || typeof data.link_id !== 'string') {
            console.warn(`[child-consent] ${fn} returned an unexpected shape`)
            return failed()
          }
          linkId = data.link_id
          aiConsent = consentInput.aiConsent
        } else {
          linkId = body.linkId as string
          aiConsent = isRecord(data) && typeof data.ai_consent === 'boolean' ? data.ai_consent : null
        }
      } catch {
        console.warn(`[child-consent] ${fn} threw`)
        return failed()
      }

      const email = consentConfirmEmail(guardianConfirmUrl(deps.appBaseUrl, token), aiConsent)
      const sent = await notifyAndLog(client, deps.notifier, { kind: 'guardian_consent_confirm', userId: user.id, linkId, to: user.email, ...email }, 'child-consent')
      return json(200, { ok: true, linkId, notification: sent.status })
    }

    // end: withdraw consent → delete the child account (if one was claimed) → notice to the guardian.
    const linkId = body.linkId as string
    let childUserId: string | null
    try {
      const { data, error } = await client.rpc('mc_child_end', { p_guardian_id: user.id, p_link_id: linkId, p_reason: 'withdrawn' })
      if (error) return consentRpcError(error, 'mc_child_end')
      childUserId = isRecord(data) && typeof data.child_user_id === 'string' && data.child_user_id !== '' ? data.child_user_id : null
    } catch {
      console.warn('[child-consent] mc_child_end threw')
      return failed()
    }

    let childDeleted = false
    if (childUserId) {
      let age: boolean | null
      try {
        age = await ageRow(client, childUserId)
      } catch (error) {
        console.warn('[child-consent] age lookup failed', error instanceof Error ? error.message : 'unknown')
        return failed()
      }
      if (age === true) {
        // Never delete an account confirmed as 14+ (it should not be linked as a child at all).
        console.warn('[child-consent] linked account is age-confirmed; not deleted')
      } else {
        if (!(await deleteAccount(client, childUserId, 'child-consent'))) return failed()
        childDeleted = true
      }
    }

    await notifyAndLog(client, deps.notifier, { kind: 'guardian_consent_withdrawn', userId: user.id, linkId, to: user.email, ...consentWithdrawnEmail(childDeleted) }, 'child-consent')
    return json(200, { ok: true, childDeleted })
  }
}

// ---------------------------------------------------------------------------
// POST /api/child-consent-confirm
// ---------------------------------------------------------------------------

export function createConsentConfirmHandler(deps: ConfirmDeps): (request: Request) => Promise<Response> {
  const hashToken = deps.hashToken ?? hashConfirmToken
  const failed = () => errorBody(500, MESSAGES.confirmFailed, 'confirm_failed', { retryable: true })

  return async (request) => {
    if (request.method !== 'POST') return methodNotAllowed()
    if (!deps.rateLimiter.hit(clientIp(request))) return errorBody(429, COMMON.rateLimited, 'rate_limited')
    const body = await readBody(request)
    if (!body || typeof body.token !== 'string') return errorBody(400, COMMON.badRequest, 'bad_request')
    const token = body.token.trim()
    if (!TOKEN.test(token)) return errorBody(400, MESSAGES.invalidToken, 'invalid_token')

    const client = serviceClient(deps)
    if (!client) {
      console.warn('[child-consent-confirm] service client is not configured')
      return errorBody(503, MESSAGES.confirmUnavailable, 'confirm_unavailable')
    }

    let linkId: string | null
    let guardianId: string | null
    let already: boolean
    try {
      const { data, error } = await client.rpc('mc_child_consent_confirm', { p_token_hash: hashToken(token) })
      if (error) {
        console.warn('[child-consent-confirm] mc_child_consent_confirm failed', errorCode(error))
        return isMissingFunction(error) ? errorBody(503, MESSAGES.confirmUnavailable, 'confirm_unavailable') : failed()
      }
      if (isRecord(data) && data.ok === false) {
        if (data.code === 'expired_token') return errorBody(410, MESSAGES.expiredToken, 'expired_token')
        if (data.code === 'invalid_token') return errorBody(400, MESSAGES.invalidToken, 'invalid_token')
      }
      if (!isRecord(data) || data.ok !== true) {
        console.warn('[child-consent-confirm] mc_child_consent_confirm returned an unexpected shape')
        return failed()
      }
      linkId = typeof data.link_id === 'string' ? data.link_id : null
      guardianId = typeof data.guardian_id === 'string' ? data.guardian_id : null
      already = data.already === true
    } catch {
      console.warn('[child-consent-confirm] mc_child_consent_confirm threw')
      return failed()
    }

    // First confirmation: tell the guardian (best effort; the consent is already confirmed).
    if (!already && guardianId) {
      let to: string | null = null
      try {
        const { data, error } = await client.auth.admin.getUserById(guardianId)
        if (error) console.warn('[child-consent-confirm] getUserById failed', errorCode(error))
        else to = typeof data?.user?.email === 'string' && data.user.email !== '' ? data.user.email : null
      } catch {
        console.warn('[child-consent-confirm] getUserById threw')
      }
      await notifyAndLog(client, deps.notifier, { kind: 'guardian_consent_done', userId: guardianId, linkId, to, ...consentDoneEmail(deps.appBaseUrl) }, 'child-consent-confirm')
    }

    return json(200, { ok: true, already })
  }
}
