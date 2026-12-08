import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APPSTORE_CANCEL_NOTE, FREE_PLAN_TEXT, FREE_SUBSCRIPTION, planButtons, planNote, PLUS_PLAN_TEXT, type MySubscription } from '../../billing/plans'
import { SettingsHub } from './SettingsHub'
import { SettingsPlanView } from './SettingsPlanPage'
import { SettingsSheet } from './SettingsSheet'
import { parseSettingsPage, SETTINGS_PAGE_TITLES } from './settingsUtil'

afterEach(() => {
  vi.unstubAllEnvs()
})

const plus: MySubscription = {
  plan: 'plus',
  status: 'active',
  entitled: true,
  billingPeriod: 'monthly',
  periodEnd: '2027-01-07T15:00:00.000Z',
  cancelAtPeriodEnd: false,
  source: 'manual',
  isPurchaser: true,
}
const adult = { demo: false, child: false, hasHousehold: true }
const noop = () => undefined

const view = (
  subscription: MySubscription | null,
  buttons = subscription ? planButtons(subscription, adult) : [],
  note = subscription ? planNote(subscription, adult) : null,
) => renderToStaticMarkup(<SettingsPlanView subscription={subscription} buttons={buttons} note={note} onAction={noop} onBack={noop} />)

const sheet = (page?: string) => renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page }} close={noop} />)

describe('flag off (default)', () => {
  it('has no plan row in the hub', () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', '')
    const html = renderToStaticMarkup(<SettingsHub onOpen={noop} />)
    expect(html).toContain('계정 및 가족 공유')
    expect(html).not.toContain('요금제')
  })
  it("a 'plan' deep link falls back to the hub", () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', '')
    expect(parseSettingsPage('plan')).toBeNull()
    expect(parseSettingsPage('plan', false)).toBeNull()
    const html = sheet('plan')
    expect(html).toContain('계정 및 가족 공유')
    expect(html).not.toContain('요금제')
  })
})

describe('flag on', () => {
  it('shows the 요금제 row in the account group and opens the page by deep link', () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', '1')
    expect(parseSettingsPage('plan')).toBe('plan')
    expect(SETTINGS_PAGE_TITLES.plan).toBe('요금제 안내')
    const hub = renderToStaticMarkup(<SettingsHub onOpen={noop} />)
    expect(hub).toContain('요금제')
    expect(hub.indexOf('요금제')).toBeGreaterThan(hub.indexOf('계정 및 가족 공유'))
    const page = sheet('plan')
    expect(page).toContain('요금제 안내')
    expect(page).toContain(FREE_PLAN_TEXT)
  })

  it('renders the plans and the four status variants', () => {
    const free = view(FREE_SUBSCRIPTION)
    expect(free).toContain('요금제 안내')
    expect(free).toContain(FREE_PLAN_TEXT)
    expect(free).toContain(PLUS_PLAN_TEXT)
    expect(free).toContain('무료 이용 중')
    expect(free).toContain('월간 구독 4,900원')
    expect(free).toContain('연간 구독 49,000원')
    expect(free).not.toContain('구독 해지')

    const active = view(plus)
    expect(active).toContain('플러스 이용 중 · 2027.01.08까지')
    expect(active).toContain('구독 해지')
    expect(active).not.toContain('월간 구독')

    const canceling = view({ ...plus, cancelAtPeriodEnd: true })
    expect(canceling).toContain('해지 예약됨 · 2027.01.08까지 이용')
    expect(canceling).not.toContain('구독 해지')

    expect(view({ ...plus, status: 'grace' })).toContain('결제 확인 중')
    expect(view({ ...plus, status: 'past_due', entitled: false, plan: 'free' })).toContain('무료 이용 중')
  })

  it('App Store subscription: no 구독 해지, the App Store note instead', () => {
    const html = view({ ...plus, source: 'ios_appstore' })
    expect(html).toContain('플러스 이용 중 · 2027.01.08까지')
    expect(html).not.toContain('구독 해지')
    expect(html).toContain(APPSTORE_CANCEL_NOTE)
    expect(view(plus)).not.toContain('App Store에서 구독했어요')
  })

  it('shows no buttons for demo, child accounts or without a household', () => {
    for (const ctx of [
      { ...adult, demo: true },
      { ...adult, child: true },
      { ...adult, hasHousehold: false },
    ]) {
      const html = view(FREE_SUBSCRIPTION, planButtons(FREE_SUBSCRIPTION, ctx))
      expect(html).toContain('무료 이용 중')
      expect(html).not.toContain('월간 구독')
      expect(html).not.toContain('연간 구독')
      expect(html).not.toContain('구독 해지')
    }
  })

  it('shows a loading / failed line before the subscription is known', () => {
    expect(view(null)).toContain('확인 중…')
    expect(
      renderToStaticMarkup(<SettingsPlanView subscription={null} failed buttons={[]} onAction={noop} onBack={noop} />),
    ).toContain('요금제 정보를 불러오지 못했어요.')
  })
})
