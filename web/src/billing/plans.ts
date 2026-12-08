// Plan prices and user-visible text (docs/SUBSCRIPTION_PLAN.md §1-6), plus pure helpers for the 요금제 screens.
// Real payment is not connected yet: every billing action currently answers 501 on the server.

export type PlanId = 'free' | 'plus'
export type BillingPeriod = 'monthly' | 'yearly'
export type SubscriptionStatus = 'none' | 'active' | 'grace' | 'past_due' | 'canceled' | 'expired'

export const PLUS_MONTHLY_PRICE_KRW = 4_900
export const PLUS_YEARLY_PRICE_KRW = 49_000
export const FREE_MONTHLY_IMAGES = 30
export const PLUS_MONTHLY_IMAGES = 200

// Settings hub row and page
export const PLAN_ROW_TITLE = '요금제'
export const PLAN_PAGE_TITLE = '요금제 안내'
export const PLAN_LABELS: Record<PlanId, string> = { free: '무료', plus: '플러스' }

// Plan descriptions
export const FREE_PLAN_TEXT = 'AI 영수증 인식 월 30장(가족 합산). 직접 입력, 동기화, 기기 안 인식은 제한 없이 써요.'
export const PLUS_PLAN_TEXT = '월 4,900원 / 연 49,000원. AI 영수증 인식 월 200장(가족 합산). 가족 한 명이 구독하면 모두 함께 써요.'

// Status lines
export const STATUS_FREE = '무료 이용 중'
export const STATUS_PENDING = '결제 확인 중'
export const statusPlus = (date: string) => `플러스 이용 중 · ${date}까지`
export const statusCancelScheduled = (date: string) => `해지 예약됨 · ${date}까지 이용`

// Buttons and messages
export const MONTHLY_BUTTON = '월간 구독 4,900원'
export const YEARLY_BUTTON = '연간 구독 49,000원'
export const CANCEL_BUTTON = '구독 해지'
export const VIEW_PLANS_BUTTON = '요금제 보기'
export const BILLING_NOT_READY = '결제는 아직 준비 중이에요.'
export const APPSTORE_CANCEL_NOTE = 'App Store에서 구독했어요. 아이폰 설정 → Apple 계정 → 구독에서 해지할 수 있어요.'
export const BILLING_RETURN_SUCCESS = '결제를 확인하고 있어요.'
export const BILLING_RETURN_FAIL = '결제를 완료하지 못했어요.'
export const UPGRADE_NOTICE = '이번 달 무료 AI 인식을 다 썼어요. 플러스로 바꾸면 가족이 함께 월 200장까지 쓸 수 있어요.'

/** my_subscription() answer (docs/SUBSCRIPTION_PLAN.md §1-1). */
export interface MySubscription {
  plan: PlanId
  status: SubscriptionStatus
  entitled: boolean
  billingPeriod: BillingPeriod | null
  /** UTC ISO string or null. */
  periodEnd: string | null
  cancelAtPeriodEnd: boolean
  source: string | null
  isPurchaser: boolean
}

/** No 가계부 / no subscription row (also what demo mode shows). */
export const FREE_SUBSCRIPTION: MySubscription = {
  plan: 'free',
  status: 'none',
  entitled: false,
  billingPeriod: null,
  periodEnd: null,
  cancelAtPeriodEnd: false,
  source: null,
  isPurchaser: false,
}

const STATUSES: readonly SubscriptionStatus[] = ['none', 'active', 'grace', 'past_due', 'canceled', 'expired']

/** my_subscription() JSON (object or one-row array) → MySubscription; malformed → null. */
export function parseMySubscription(data: unknown): MySubscription | null {
  const row = Array.isArray(data) ? data[0] : data
  if (typeof row !== 'object' || row === null) return null
  const o = row as Record<string, unknown>
  if (o.plan !== 'free' && o.plan !== 'plus') return null
  const status = STATUSES.includes(o.status as SubscriptionStatus) ? (o.status as SubscriptionStatus) : 'none'
  const entitled = o.entitled === true
  return {
    plan: entitled ? o.plan : 'free',
    status,
    entitled,
    billingPeriod: o.billing_period === 'monthly' || o.billing_period === 'yearly' ? o.billing_period : null,
    periodEnd: typeof o.period_end === 'string' && o.period_end.length > 0 ? o.period_end : null,
    cancelAtPeriodEnd: o.cancel_at_period_end === true,
    source: typeof o.source === 'string' ? o.source : null,
    isPurchaser: o.is_purchaser === true,
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** UTC ISO → "YYYY.MM.DD" in KST (whatever the device time zone); null when missing or unparsable. */
export function formatPeriodEnd(value: string | null): string | null {
  if (!value) return null
  const ms = new Date(value).getTime()
  if (Number.isNaN(ms)) return null
  const kst = new Date(ms + KST_OFFSET_MS)
  return `${kst.getUTCFullYear()}.${pad2(kst.getUTCMonth() + 1)}.${pad2(kst.getUTCDate())}`
}

/** Hub row value: 플러스 while entitled, otherwise 무료. */
export function planLabel(sub: MySubscription): string {
  return PLAN_LABELS[sub.entitled ? 'plus' : 'free']
}

/**
 * Status line (same rule as iOS; dates in KST on both). Not entitled (none / expired / canceled / past_due) → 무료 이용 중.
 * Entitled: cancel reserved → 해지 예약됨, grace (payment being retried) → 결제 확인 중, otherwise → 플러스 이용 중.
 * An unparsable period end drops the date part.
 */
export function planStatusText(sub: MySubscription): string {
  if (!sub.entitled) return STATUS_FREE
  const date = formatPeriodEnd(sub.periodEnd)
  if (sub.cancelAtPeriodEnd) return date ? statusCancelScheduled(date) : '해지 예약됨'
  if (sub.status === 'grace') return STATUS_PENDING
  return date ? statusPlus(date) : '플러스 이용 중'
}

export type PlanAction = { action: 'checkout'; period: BillingPeriod } | { action: 'cancel' }

export interface PlanButton {
  label: string
  request: PlanAction
}

export interface PlanButtonContext {
  demo: boolean
  child: boolean
  hasHousehold: boolean
}

const buttonsHidden = (ctx: PlanButtonContext) => ctx.demo || ctx.child || !ctx.hasHousehold
/** Entitled, not reserved for cancel and bought in the App Store: it can only be cancelled in the iPhone settings. */
const appStoreCancelOnly = (sub: MySubscription) => sub.entitled && !sub.cancelAtPeriodEnd && sub.source === 'ios_appstore'

/**
 * Buttons to show: none for demo / child / no 가계부; subscribe when not entitled; cancel when entitled and not
 * already reserved, except for App Store subscriptions (cancelled in the iPhone settings, see planNote).
 */
export function planButtons(sub: MySubscription, ctx: PlanButtonContext): PlanButton[] {
  if (buttonsHidden(ctx)) return []
  if (!sub.entitled) {
    return [
      { label: MONTHLY_BUTTON, request: { action: 'checkout', period: 'monthly' } },
      { label: YEARLY_BUTTON, request: { action: 'checkout', period: 'yearly' } },
    ]
  }
  if (sub.cancelAtPeriodEnd || appStoreCancelOnly(sub)) return []
  return [{ label: CANCEL_BUTTON, request: { action: 'cancel' } }]
}

/** Note shown where "구독 해지" would be: how to cancel an App Store subscription. null otherwise. */
export function planNote(sub: MySubscription, ctx: PlanButtonContext): string | null {
  if (buttonsHidden(ctx)) return null
  return appStoreCancelOnly(sub) ? APPSTORE_CANCEL_NOTE : null
}

// ---------------------------------------------------------------------------
// Checkout return URL: `/?billing=success|fail` (POST /api/billing checkout successUrl / failUrl)

export const BILLING_RETURN_PARAM = 'billing'
export type BillingReturn = 'success' | 'fail'

/** `?billing=success|fail` → the result; anything else (missing, other values) → null. */
export function parseBillingReturn(search: string): BillingReturn | null {
  const value = new URLSearchParams(search).get(BILLING_RETURN_PARAM)
  return value === 'success' || value === 'fail' ? value : null
}

/** Whether the URL has a `billing` parameter at all (also unknown values, which are stripped too). */
export function hasBillingParam(search: string): boolean {
  return new URLSearchParams(search).has(BILLING_RETURN_PARAM)
}

/** Same URL without `billing` (other query params and the hash are kept). */
export function stripBillingParam(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(BILLING_RETURN_PARAM)
  return url.toString()
}

/** Toast after coming back from the checkout. */
export function billingReturnToast(result: BillingReturn): { message: string; kind: 'info' | 'error' } {
  return result === 'success' ? { message: BILLING_RETURN_SUCCESS, kind: 'info' } : { message: BILLING_RETURN_FAIL, kind: 'error' }
}
