import { describe, expect, it } from 'vitest'
import {
  APPSTORE_CANCEL_NOTE,
  billingReturnToast,
  CANCEL_BUTTON,
  hasBillingParam,
  parseBillingReturn,
  planNote,
  stripBillingParam,
  FREE_PLAN_TEXT,
  FREE_SUBSCRIPTION,
  formatPeriodEnd,
  MONTHLY_BUTTON,
  parseMySubscription,
  planButtons,
  planLabel,
  planStatusText,
  PLUS_PLAN_TEXT,
  UPGRADE_NOTICE,
  YEARLY_BUTTON,
  type MySubscription,
} from './plans'

const plus = (over: Partial<MySubscription> = {}): MySubscription => ({
  plan: 'plus',
  status: 'active',
  entitled: true,
  billingPeriod: 'monthly',
  periodEnd: '2027-01-07T15:00:00.000Z',
  cancelAtPeriodEnd: false,
  source: 'manual',
  isPurchaser: true,
  ...over,
})

const adult = { demo: false, child: false, hasHousehold: true }

describe('plan text (§1-6)', () => {
  it('keeps the exact Korean strings', () => {
    expect(FREE_PLAN_TEXT).toBe('AI 영수증 인식 월 30장(가족 합산). 직접 입력, 동기화, 기기 안 인식은 제한 없이 써요.')
    expect(PLUS_PLAN_TEXT).toBe('월 4,900원 / 연 49,000원. AI 영수증 인식 월 200장(가족 합산). 가족 한 명이 구독하면 모두 함께 써요.')
    expect(UPGRADE_NOTICE).toBe('이번 달 무료 AI 인식을 다 썼어요. 플러스로 바꾸면 가족이 함께 월 200장까지 쓸 수 있어요.')
    expect([MONTHLY_BUTTON, YEARLY_BUTTON, CANCEL_BUTTON]).toEqual(['월간 구독 4,900원', '연간 구독 49,000원', '구독 해지'])
  })
})

describe('parseMySubscription', () => {
  it('maps the RPC JSON', () => {
    expect(
      parseMySubscription({
        plan: 'plus',
        status: 'active',
        entitled: true,
        billing_period: 'yearly',
        period_end: '2027-01-07T15:00:00Z',
        cancel_at_period_end: false,
        source: 'manual',
        is_purchaser: false,
      }),
    ).toEqual(plus({ billingPeriod: 'yearly', periodEnd: '2027-01-07T15:00:00Z', isPurchaser: false }))
  })
  it('reads the no-household answer as free / none, and one-row arrays', () => {
    expect(parseMySubscription({ plan: 'free', status: 'none', entitled: false, billing_period: null, period_end: null })).toEqual(FREE_SUBSCRIPTION)
    expect(parseMySubscription([{ plan: 'free', status: 'none', entitled: false }])).toEqual(FREE_SUBSCRIPTION)
  })
  it('rejects malformed answers and never reports plus without entitlement', () => {
    expect(parseMySubscription(null)).toBeNull()
    expect(parseMySubscription('x')).toBeNull()
    expect(parseMySubscription({ plan: 'gold' })).toBeNull()
    expect(parseMySubscription({ plan: 'plus', status: 'expired', entitled: false })?.plan).toBe('free')
    expect(parseMySubscription({ plan: 'free', status: 'weird', entitled: false })?.status).toBe('none')
  })
})

describe('status text (4 variants)', () => {
  it('formats the period end in KST', () => {
    expect(formatPeriodEnd('2027-01-07T15:00:00.000Z')).toBe('2027.01.08')
    expect(formatPeriodEnd('2027-01-07T14:59:59.000Z')).toBe('2027.01.07')
    expect(formatPeriodEnd(null)).toBeNull()
    expect(formatPeriodEnd('nope')).toBeNull()
  })
  it('free', () => {
    expect(planStatusText(FREE_SUBSCRIPTION)).toBe('무료 이용 중')
    expect(planStatusText(plus({ status: 'expired', entitled: false, plan: 'free' }))).toBe('무료 이용 중')
    expect(planStatusText(plus({ status: 'canceled', entitled: false, plan: 'free' }))).toBe('무료 이용 중')
    expect(planStatusText(plus({ status: 'past_due', entitled: false, plan: 'free' }))).toBe('무료 이용 중')
    expect(planLabel(FREE_SUBSCRIPTION)).toBe('무료')
  })
  it('plus', () => {
    expect(planStatusText(plus())).toBe('플러스 이용 중 · 2027.01.08까지')
    expect(planStatusText(plus({ periodEnd: 'nope' }))).toBe('플러스 이용 중')
    expect(planLabel(plus())).toBe('플러스')
  })
  it('cancel scheduled', () => {
    expect(planStatusText(plus({ cancelAtPeriodEnd: true }))).toBe('해지 예약됨 · 2027.01.08까지 이용')
    expect(planStatusText(plus({ cancelAtPeriodEnd: true, periodEnd: null }))).toBe('해지 예약됨')
  })
  it('payment pending (grace, entitled)', () => {
    expect(planStatusText(plus({ status: 'grace' }))).toBe('결제 확인 중')
    expect(planLabel(plus({ status: 'grace' }))).toBe('플러스')
  })
})

describe('planButtons', () => {
  it('free adult with a household: monthly + yearly checkout', () => {
    expect(planButtons(FREE_SUBSCRIPTION, adult)).toEqual([
      { label: '월간 구독 4,900원', request: { action: 'checkout', period: 'monthly' } },
      { label: '연간 구독 49,000원', request: { action: 'checkout', period: 'yearly' } },
    ])
  })
  it('plus: cancel, unless already reserved', () => {
    expect(planButtons(plus(), adult)).toEqual([{ label: '구독 해지', request: { action: 'cancel' } }])
    expect(planButtons(plus({ cancelAtPeriodEnd: true }), adult)).toEqual([])
    expect(planButtons(plus({ status: 'grace' }), adult)).toEqual([{ label: '구독 해지', request: { action: 'cancel' } }])
  })
  it('past_due is free: subscribe buttons', () => {
    expect(planButtons(plus({ status: 'past_due', entitled: false, plan: 'free' }), adult).map((b) => b.label)).toEqual([
      '월간 구독 4,900원',
      '연간 구독 49,000원',
    ])
  })
  it('hidden for demo, child accounts and users without a household', () => {
    for (const sub of [FREE_SUBSCRIPTION, plus()]) {
      expect(planButtons(sub, { ...adult, demo: true })).toEqual([])
      expect(planButtons(sub, { ...adult, child: true })).toEqual([])
      expect(planButtons(sub, { ...adult, hasHousehold: false })).toEqual([])
    }
  })
})

describe('App Store subscriptions', () => {
  it('no cancel button; the note explains where to cancel', () => {
    const appstore = plus({ source: 'ios_appstore' })
    expect(APPSTORE_CANCEL_NOTE).toBe('App Store에서 구독했어요. 아이폰 설정 → Apple 계정 → 구독에서 해지할 수 있어요.')
    expect(planButtons(appstore, adult)).toEqual([])
    expect(planNote(appstore, adult)).toBe(APPSTORE_CANCEL_NOTE)
    expect(planButtons(plus({ source: 'ios_appstore', status: 'grace' }), adult)).toEqual([])
    expect(planNote(plus({ source: 'ios_appstore', status: 'grace' }), adult)).toBe(APPSTORE_CANCEL_NOTE)
  })
  it('no note for other sources, a reserved cancel, an expired subscription or hidden contexts', () => {
    expect(planNote(plus(), adult)).toBeNull()
    expect(planNote(plus({ source: 'web_toss' }), adult)).toBeNull()
    expect(planNote(plus({ source: 'ios_appstore', cancelAtPeriodEnd: true }), adult)).toBeNull()
    expect(planButtons(plus({ source: 'ios_appstore', cancelAtPeriodEnd: true }), adult)).toEqual([])
    const expired = plus({ source: 'ios_appstore', status: 'expired', entitled: false, plan: 'free' })
    expect(planNote(expired, adult)).toBeNull()
    expect(planButtons(expired, adult).map((b) => b.label)).toEqual(['월간 구독 4,900원', '연간 구독 49,000원'])
    for (const ctx of [{ ...adult, demo: true }, { ...adult, child: true }, { ...adult, hasHousehold: false }]) {
      expect(planNote(plus({ source: 'ios_appstore' }), ctx)).toBeNull()
    }
  })
})

describe('checkout return URL (?billing=success|fail)', () => {
  it('parses success / fail only', () => {
    expect(parseBillingReturn('?billing=success')).toBe('success')
    expect(parseBillingReturn('?billing=fail')).toBe('fail')
    expect(parseBillingReturn('?x=1&billing=fail')).toBe('fail')
    expect(parseBillingReturn('?billing=ok')).toBeNull()
    expect(parseBillingReturn('?billing=')).toBeNull()
    expect(parseBillingReturn('')).toBeNull()
    expect(parseBillingReturn('?open=children')).toBeNull()
  })
  it('detects and strips the parameter, keeping the rest of the URL', () => {
    expect(hasBillingParam('?billing=weird')).toBe(true)
    expect(hasBillingParam('?open=children')).toBe(false)
    expect(stripBillingParam('https://app.test/?billing=success')).toBe('https://app.test/')
    expect(stripBillingParam('https://app.test/?a=1&billing=fail#top')).toBe('https://app.test/?a=1#top')
  })
  it('toast text', () => {
    expect(billingReturnToast('success')).toEqual({ message: '결제를 확인하고 있어요.', kind: 'info' })
    expect(billingReturnToast('fail')).toEqual({ message: '결제를 완료하지 못했어요.', kind: 'error' })
  })
})
