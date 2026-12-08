// Guardian side of child accounts (docs/CHILD_CONSENT_PLAN.md §1–3): my_children / set_child_ai_consent /
// reissue_child_invite RPCs and POST /api/child-consent (request / resend / end). Error codes become Korean
// messages here; the settings page (SettingsChildrenPage.tsx) only shows them.

import { AI_CONSENT_VERSION } from '../legal/consentText'
import { GUARDIAN_CONSENT_VERSION } from '../legal/guardianConsentText'
import { postJson, type RpcCall } from './ageGate'
import { getSupabase } from './supabase'

export const CHILD_CONSENT_ENDPOINT = '/api/child-consent'
export const CHILD_CONSENT_SOURCE = 'web'
/** What the guardian types to withdraw the consent (and what the server checks in `confirm`). */
export const CHILD_END_CONFIRM = '자녀 계정 삭제'
/** Most open children per guardian (server: too_many_children above this). */
export const MAX_OPEN_CHILDREN = 5

/**
 * 'ended' appears only for a withdrawn consent whose child account is not deleted yet (my_children keeps it
 * so the guardian can finish the deletion: POST {action:'end'} again).
 */
export type ChildLinkStatus = 'email_pending' | 'confirmed' | 'active' | 'ended'
export type NotificationStatus = 'pending' | 'sent' | 'failed' | null

export interface ChildLink {
  linkId: string
  status: ChildLinkStatus
  /** 'YYYY-MM' */
  birthYm: string | null
  childName: string | null
  childEmail: string | null
  aiConsent: boolean
  inviteCode: string | null
  inviteExpiresAt: string | null
  confirmExpiresAt: string | null
  notificationStatus: NotificationStatus
  consentedAt: string | null
  confirmedAt: string | null
  claimedAt: string | null
  entryCount: number
}

// ---------------------------------------------------------------------------
// Pure helpers

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function linkStatus(value: unknown): ChildLinkStatus | null {
  return value === 'email_pending' || value === 'confirmed' || value === 'active' || value === 'ended' ? value : null
}

function notification(value: unknown): NotificationStatus {
  return value === 'pending' || value === 'sent' || value === 'failed' ? value : null
}

/** my_children() answer → links (malformed rows dropped; 'ended' = deletion still to finish). */
export function parseChildren(data: unknown): ChildLink[] {
  const rows = Array.isArray(data) ? data : []
  const out: ChildLink[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const o = row as Record<string, unknown>
    const linkId = str(o.link_id)
    const status = linkStatus(o.status)
    if (!linkId || !status) continue
    const count = typeof o.entry_count === 'string' ? Number(o.entry_count) : o.entry_count
    out.push({
      linkId,
      status,
      birthYm: str(o.child_birth_ym),
      childName: str(o.child_name),
      childEmail: str(o.child_email),
      aiConsent: o.ai_consent === true,
      inviteCode: str(o.invite_code),
      inviteExpiresAt: str(o.invite_expires_at),
      confirmExpiresAt: str(o.confirm_expires_at),
      notificationStatus: notification(o.notification_status),
      consentedAt: str(o.consented_at),
      confirmedAt: str(o.confirmed_at),
      claimedAt: str(o.claimed_at),
      entryCount: typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
    })
  }
  return out
}

export const CHILD_DELETE_PENDING_LABEL = '삭제 마무리 필요'
export const CHILD_DELETE_PENDING_NOTE = '동의는 철회했지만 자녀 계정을 아직 다 지우지 못했어요. 다시 시도해 주세요.'
export const CHILD_DELETE_RETRY_LABEL = '자녀 계정 삭제 다시 시도'

/** Status label of §3 screen 4. */
export function childStatusLabel(link: Pick<ChildLink, 'status' | 'notificationStatus'>): string {
  if (link.status === 'ended') return CHILD_DELETE_PENDING_LABEL
  if (link.status === 'active') return '사용 중'
  if (link.status === 'confirmed') return '초대 코드 발급됨'
  return link.notificationStatus === 'sent' ? '메일 확인 필요' : '확인 메일 발송 대기'
}

/** 'YYYY-MM' → "2015년 3월생"; anything else → null. */
export function formatBirthYm(ym: string | null | undefined): string | null {
  const m = ym ? /^(\d{4})-(\d{2})$/.exec(ym) : null
  if (!m) return null
  return `${m[1]}년 ${Number(m[2])}월생`
}

/** Display name of a child row. */
export function childTitle(link: Pick<ChildLink, 'childName' | 'childEmail' | 'birthYm'>): string {
  return link.childName ?? link.childEmail ?? `자녀${formatBirthYm(link.birthYm) ? ` (${formatBirthYm(link.birthYm)})` : ''}`
}

export function makeBirthYm(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
}

/**
 * Under 14 by birth year-month: the server treats a child as 14+ from the 1st of the month after the month
 * they turn 14, so the child is still under 14 before that day. A future month is not valid.
 */
export function birthYmCheck(ym: string, today: Date): 'ok' | 'invalid' | 'future' | 'notUnder14' {
  const m = /^(\d{4})-(\d{2})$/.exec(ym)
  if (!m) return 'invalid'
  const year = Number(m[1])
  const month = Number(m[2])
  if (month < 1 || month > 12 || year < 1900) return 'invalid'
  const nowIndex = today.getFullYear() * 12 + today.getMonth() // months since year 0, 0-based month
  const birthIndex = year * 12 + (month - 1)
  if (birthIndex > nowIndex) return 'future'
  // Adult from the first day of (birth month + 14 years + 1 month).
  const adultIndex = birthIndex + 14 * 12 + 1
  return nowIndex >= adultIndex ? 'notUnder14' : 'ok'
}

export const BIRTH_YM_MESSAGES: Record<Exclude<ReturnType<typeof birthYmCheck>, 'ok'>, string> = {
  invalid: '자녀의 태어난 해와 달을 골라 주세요.',
  future: '태어난 달이 오늘보다 뒤예요. 다시 골라 주세요.',
  notUnder14: '만 14세 미만 자녀만 보호자 동의로 가입해요. 만 14세 이상이면 자녀가 직접 가입할 수 있어요.',
}

/** Years offered in the birth-year picker: this year back to 15 years ago. */
export function birthYearOptions(today: Date): number[] {
  const year = today.getFullYear()
  return Array.from({ length: 16 }, (_, i) => year - i)
}

/** Links that count toward the limit of MAX_OPEN_CHILDREN ('ended' ones do not). */
export function openChildCount(links: readonly Pick<ChildLink, 'status'>[]): number {
  return links.filter((l) => l.status !== 'ended').length
}

export function isEndConfirmText(text: string): boolean {
  return text.trim() === CHILD_END_CONFIRM
}

// ---------------------------------------------------------------------------
// Errors

const ERROR_MESSAGES: Record<string, string> = {
  not_under_14: BIRTH_YM_MESSAGES.notUnder14,
  invalid_birth_ym: BIRTH_YM_MESSAGES.invalid,
  guardian_check_required: '법정대리인 확인에 체크해 주세요.',
  confirm_mismatch: `확인 문구가 맞지 않아요. '${CHILD_END_CONFIRM}'를 정확히 입력해 주세요.`,
  age_check_required: '만 14세 이상 확인을 마친 보호자만 할 수 있어요. 앱을 다시 열어 확인해 주세요.',
  not_member: '가계부에 참여한 뒤에 할 수 있어요.',
  not_found: '자녀 정보를 찾지 못했어요. 목록을 새로 불러와 주세요.',
  too_many_children: `자녀 계정은 ${MAX_OPEN_CHILDREN}명까지 만들 수 있어요.`,
  child_not_allowed: '자녀 계정에서는 할 수 없어요.',
  not_confirmed: '보호자 확인 메일의 링크를 누른 뒤에 초대 코드를 받을 수 있어요.',
  invalid_status: '지금 상태에서는 새 초대 코드를 발급할 수 없어요. 확인 메일을 아직 누르지 않았거나 자녀가 이미 가입했어요.',
  unauthorized: '로그인이 만료됐어요. 다시 로그인한 뒤 시도해 주세요.',
  rate_limited: '잠시 뒤에 다시 시도해 주세요.',
  consent_unavailable: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
  auth_unavailable: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.',
  consent_failed: '처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
  bad_request: '요청이 올바르지 않아요. 화면을 새로 고친 뒤 다시 시도해 주세요.',
}
export const CHILDREN_NETWORK_MESSAGE = '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
const GENERIC_MESSAGE = ERROR_MESSAGES.consent_failed

/** Error code (API `code`, or an RPC exception text that contains it) / HTTP status → Korean message. */
export function childErrorMessage(code: string | null | undefined, status?: number | null): string {
  if (code) {
    if (ERROR_MESSAGES[code]) return ERROR_MESSAGES[code]
    for (const [known, message] of Object.entries(ERROR_MESSAGES)) {
      if (code.includes(known)) return message
    }
  }
  if (status === null) return CHILDREN_NETWORK_MESSAGE
  if (status === 401) return ERROR_MESSAGES.unauthorized
  if (status === 404) return ERROR_MESSAGES.not_found
  if (status === 429) return ERROR_MESSAGES.rate_limited
  if (status === 503) return ERROR_MESSAGES.consent_unavailable
  return GENERIC_MESSAGE
}

export class ChildConsentError extends Error {
  readonly status: number | null
  readonly code: string | null
  constructor(message: string, status: number | null = null, code: string | null = null) {
    super(message)
    this.name = 'ChildConsentError'
    this.status = status
    this.code = code
  }
}

// ---------------------------------------------------------------------------
// Guardian consent messages (§3 screen 5)

export const CONSENT_PENDING_MESSAGE = '지금은 확인 메일을 보낼 수 없어요(발송 대기). 메일이 확인될 때까지 자녀는 가입할 수 없어요.'

export function consentSentMessage(email: string | null | undefined): string {
  const who = email?.trim() || '보호자 계정'
  return `${who} 주소로 확인 메일을 보냈어요. 메일의 링크를 눌러야 동의가 끝나요.`
}

export type NotificationResult = 'sent' | 'pending' | 'failed'

export function notificationMessage(result: NotificationResult, email: string | null | undefined): string {
  return result === 'sent' ? consentSentMessage(email) : CONSENT_PENDING_MESSAGE
}

// ---------------------------------------------------------------------------
// Requests

export interface ConsentRequestInput {
  birthYm: string
  aiConsent: boolean
}

export function consentRequestBody({ birthYm, aiConsent }: ConsentRequestInput) {
  return {
    action: 'request' as const,
    birthYm,
    isGuardian: true as const,
    aiConsent,
    consentVersion: GUARDIAN_CONSENT_VERSION,
    source: CHILD_CONSENT_SOURCE,
  }
}

async function postConsent(token: string, body: unknown, fetchImpl: typeof fetch): Promise<Record<string, unknown>> {
  const res = await postJson(CHILD_CONSENT_ENDPOINT, body, token, fetchImpl)
  if (res.status === 200 && res.body.ok === true) return res.body
  const code = typeof res.body.code === 'string' ? res.body.code : null
  const status = res.status === 200 ? 500 : res.status
  throw new ChildConsentError(childErrorMessage(code, status), status, code)
}

function toNotification(value: unknown): NotificationResult {
  return value === 'sent' || value === 'failed' ? value : 'pending'
}

export interface ConsentSendResult {
  linkId: string | null
  notification: NotificationResult
}

/** request answers 400 bad_request for an invalid / future birth month. */
export const BIRTH_YM_REJECTED_MESSAGE = '자녀가 태어난 해와 달을 확인해 주세요.'

export async function requestChildConsent(
  token: string,
  input: ConsentRequestInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ConsentSendResult> {
  let body: Record<string, unknown>
  try {
    body = await postConsent(token, consentRequestBody(input), fetchImpl)
  } catch (error) {
    if (error instanceof ChildConsentError && error.code === 'bad_request') {
      throw new ChildConsentError(BIRTH_YM_REJECTED_MESSAGE, error.status, error.code)
    }
    throw error
  }
  return { linkId: str(body.linkId), notification: toNotification(body.notification) }
}

export async function resendChildConsent(token: string, linkId: string, fetchImpl: typeof fetch = fetch): Promise<ConsentSendResult> {
  const body = await postConsent(token, { action: 'resend', linkId }, fetchImpl)
  return { linkId: str(body.linkId) ?? linkId, notification: toNotification(body.notification) }
}

export async function endChildConsent(token: string, linkId: string, fetchImpl: typeof fetch = fetch): Promise<{ childDeleted: boolean }> {
  const body = await postConsent(token, { action: 'end', linkId, confirm: CHILD_END_CONFIRM }, fetchImpl)
  return { childDeleted: body.childDeleted === true }
}

// RPCs (rpc injectable for tests)

async function supabaseRpc(fn: string, args?: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new ChildConsentError(childErrorMessage(error.message), null, error.message)
  return data
}

function rpcError(error: unknown): ChildConsentError {
  if (error instanceof ChildConsentError) return error
  const text = error instanceof Error ? error.message : String(error)
  return new ChildConsentError(childErrorMessage(text), null, text)
}

export async function myChildren(rpc: RpcCall = supabaseRpc): Promise<ChildLink[]> {
  try {
    return parseChildren(await rpc('my_children'))
  } catch (error) {
    throw rpcError(error)
  }
}

export async function setChildAiConsent(linkId: string, granted: boolean, rpc: RpcCall = supabaseRpc): Promise<ChildLink[]> {
  try {
    return parseChildren(await rpc('set_child_ai_consent', { p_link_id: linkId, p_granted: granted, p_version: AI_CONSENT_VERSION }))
  } catch (error) {
    throw rpcError(error)
  }
}

export async function reissueChildInvite(linkId: string, rpc: RpcCall = supabaseRpc): Promise<unknown> {
  try {
    return await rpc('reissue_child_invite', { p_link_id: linkId })
  } catch (error) {
    throw rpcError(error)
  }
}

// ---------------------------------------------------------------------------
// ?open=children (the iOS app links guardians to https://mnck.vercel.app/?open=children)

export const OPEN_PARAM = 'open'
export const OPEN_CHILDREN_VALUE = 'children'

export function hasOpenChildrenParam(search: string): boolean {
  return new URLSearchParams(search).get(OPEN_PARAM) === OPEN_CHILDREN_VALUE
}

/** Same URL without `open` (other query params and the hash are kept). */
export function stripOpenParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(OPEN_PARAM)
  return url.toString()
}
